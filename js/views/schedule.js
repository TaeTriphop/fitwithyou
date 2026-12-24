// แท็บ "ตาราง": แผนประจำสัปดาห์ จันทร์–อาทิตย์ (ใช้ซ้ำทุกสัปดาห์)
import { store } from '../data/store.js';
import { rerender } from '../core.js';
import { esc, icon, dot, avatar, thumb, refreshBtn, sheet, toast, stepper, readNum, minuteChips } from '../ui.js';
import * as D from '../domain.js';

const st = { sel: null, sheet: null };

export function enter(p) {
  st.sel = p.day ?? D.weekdayOf(D.todayISO());
  st.sheet = null;
}

export function render() {
  const todayWd = D.weekdayOf(D.todayISO());
  const people = D.profiles();

  const strip = D.DAY_SHORT.map((short, i) => {
    const n = D.planItemsOf(i).length;
    const cls = ['day', i === st.sel && 'is-sel', i === todayWd && 'is-today', !n && 'is-rest'].filter(Boolean).join(' ');
    return `<button type="button" class="${cls}" data-act="pick" data-i="${i}" aria-pressed="${i === st.sel}" aria-label="วัน${D.DAY_FULL[i]} ${n ? `${n} ท่า` : 'พัก'}${i === todayWd ? ' วันนี้' : ''}">
      <span class="day-num">${short}</span>
      <span class="day-sub">${n ? `${n} ท่า` : 'พัก'}</span>
      ${i === todayWd ? '<span class="day-today">วันนี้</span>' : ''}
    </button>`;
  }).join('');

  const isToday = st.sel === todayWd;
  const items = D.planItemsOf(st.sel);
  const rows = items
    .map((it) => {
      const ex = D.exerciseById(it.exercise_id);
      const who = people.filter((p) => it.who.includes(p.id));
      return `<button type="button" class="card ex-card is-btn" data-act="editItem" data-id="${it.id}">
        <span class="row top">${thumb(ex)}
          <span class="stack-0 grow"><strong class="ex-name">${esc(ex.name)}</strong>
          ${who.map((p) => `<span class="person-line">${dot(p)}${esc(p.name)} · ${esc(D.targetText(ex, D.targetOrDefault(p.id, ex.id)))}</span>`).join('')}</span>
          ${icon('edit', 18)}
        </span>
      </button>`;
    })
    .join('');

  const today = D.todayISO();
  const todaySession = D.sessionOf(today);
  const todayStarted = todaySession && D.resultsOfSession(todaySession.id).length > 0;
  let cta = '';
  if (isToday) cta = `<a class="btn" href="#/workout/${today}">${todayStarted ? 'บันทึกต่อ' : 'เริ่มเล่นวันนี้'}</a>`;
  else if (items.length && !todayStarted) cta = `<a class="btn-ghost" href="#/workout/${today}/plan/${st.sel}">วันนี้เล่นแผนวัน${D.DAY_FULL[st.sel]}แทน</a>`;

  return `
    <header class="page-head">
      <h1>ตาราง</h1>
      <div class="row">${refreshBtn()}<div class="avatars">${people.map((p) => avatar(p)).join('')}</div></div>
    </header>
    <div class="days">${strip}</div>
    <div class="row between bottom">
      <div class="stack-0">
        <span class="muted">วัน${D.DAY_FULL[st.sel]}${isToday ? ' · วันนี้' : ''}</span>
        <h2>${esc(D.dayTitle(st.sel) || 'วันพัก')}</h2>
      </div>
      ${items.length ? `<span class="muted nowrap">${items.length} ท่า</span>` : ''}
    </div>
    ${rows || '<p class="muted">ยังไม่มีท่าในวันนี้</p>'}
    <a class="btn-dashed" href="#/library/day/${st.sel}">${icon('plus', 18)}เพิ่มท่าวัน${D.DAY_FULL[st.sel]}</a>
    <p class="muted center-text">แผนนี้ใช้ซ้ำทุกสัปดาห์</p>
    ${cta ? `<div class="cta-dock">${cta}</div>` : ''}
    ${renderSheet()}
  `;
}

function renderSheet() {
  if (!st.sheet) return '';
  const it = store.all('plan_items').find((x) => x.id === st.sheet.id);
  const ex = it && D.exerciseById(it.exercise_id);
  if (!ex) {
    st.sheet = null;
    return '';
  }
  const people = D.profiles();
  const u = D.unitOf(ex);
  const step = D.amountStep(ex);
  const cardio = D.isCardio(ex);

  const whoBtns = people
    .map((p) => {
      const on = it.who.includes(p.id);
      return `<button type="button" class="toggle ${on ? 'on' : ''}" data-act="toggleWho" data-pid="${p.id}" aria-pressed="${on}">${dot(p)}${esc(p.name)}</button>`;
    })
    .join('');

  const blocks = people
    .filter((p) => it.who.includes(p.id))
    .map((p) => {
      const t = D.targetOrDefault(p.id, ex.id);
      const typed = (f) => `data-change="target" data-pid="${p.id}" data-f="${f}"`;
      const a = (f, d) => `data-act="adj" data-pid="${p.id}" data-f="${f}" data-d="${d}"`;
      return `<div class="target-block">
        <div class="row">${avatar(p, 'sm')}<strong>${esc(p.name)}</strong></div>
        <div class="target-grid">
          ${D.isWeighted(ex) ? `<div class="field"><span class="label">น้ำหนัก (kg)</span>${stepper({ value: D.fmtNum(t.weight), dec: a('weight', -D.weightStep(ex)), inc: a('weight', D.weightStep(ex)), label: `น้ำหนัก ${p.name}`, change: typed('weight'), decimal: true })}</div>` : ''}
          ${cardio ? '' : `<div class="field"><span class="label">กี่เซ็ท</span>${stepper({ value: t.sets, dec: a('sets', -1), inc: a('sets', 1), label: `จำนวนเซ็ท ${p.name}`, change: typed('sets') })}</div>`}
          <div class="field"><span class="label">${cardio ? 'กี่นาที' : `${u}ต่อเซ็ท`}</span>${stepper({ value: t.reps, dec: a('reps', -step), inc: a('reps', step), label: `${cardio ? 'จำนวนนาที' : `${u}ต่อเซ็ท`} ${p.name}`, change: typed('reps') })}${cardio ? minuteChips(D.CARDIO_MINUTES, t.reps, 'setReps', `data-pid="${p.id}"`) : ''}</div>
        </div>
      </div>`;
    })
    .join('');

  const dayBtns = D.DAY_SHORT.map((d, i) => {
    const on = i === it.weekday;
    return `<button type="button" class="daypick ${on ? 'on' : ''}" data-act="moveItem" data-wd="${i}" aria-pressed="${on}" aria-label="วัน${D.DAY_FULL[i]}">${d}</button>`;
  }).join('');

  return sheet({
    title: ex.name,
    sub: `ในแผนวัน${D.DAY_FULL[it.weekday]}`,
    body: `
      <div class="field"><span class="label">ใครเล่น</span><div class="row wrap">${whoBtns}</div></div>
      ${blocks}
      ${cardio || D.isWeighted(ex) ? `<p class="muted">${cardio ? 'เวลา' : 'น้ำหนัก'}จะขยับตามที่บันทึกตอนเล่นจริงด้วย</p>` : ''}
      <div class="field"><span class="label">อยู่ในแผนวันไหน</span><div class="daypicks">${dayBtns}</div></div>
      <button type="button" class="btn-danger" data-act="removeItem">${icon('trash', 18)}เอาออกจากวัน${D.DAY_FULL[it.weekday]}</button>`,
    footer: '<button type="button" class="btn grow" data-act="closeSheet">เสร็จ</button>',
  });
}

const currentItem = () => store.all('plan_items').find((x) => x.id === st.sheet?.id);

async function saveTarget(pid, field, value) {
  const t = await D.ensureTarget(pid, currentItem().exercise_id);
  await store.update('targets', t.id, { [field]: value });
}

export const changes = {
  // พิมพ์ตัวเลขเป้าเอง
  async target(value, d) {
    const n = readNum(value, d.f === 'weight' ? { decimal: true } : { min: 1, max: d.f === 'sets' ? 20 : 1000 });
    if (n == null) {
      toast(d.f === 'weight' ? 'ใส่เป็นตัวเลข เช่น 32.5' : d.f === 'sets' ? 'ใส่จำนวนเซ็ท 1–20' : 'ใส่เป็นตัวเลขตั้งแต่ 1 ขึ้นไป');
      return rerender();
    }
    await saveTarget(d.pid, d.f, n);
  },
};

export const actions = {
  pick(d) {
    st.sel = +d.i;
    rerender();
  },
  editItem(d) {
    st.sheet = { id: d.id };
    rerender();
  },
  closeSheet() {
    st.sheet = null;
    rerender();
  },
  async toggleWho(d) {
    const it = currentItem();
    const has = it.who.includes(d.pid);
    if (has && it.who.length === 1) return toast('ต้องมีคนเล่นอย่างน้อย 1 คน');
    if (!has) await D.ensureTarget(d.pid, it.exercise_id);
    await store.update('plan_items', it.id, { who: has ? it.who.filter((x) => x !== d.pid) : [...it.who, d.pid] });
  },
  async adj(d) {
    const it = currentItem();
    const t = await D.ensureTarget(d.pid, it.exercise_id);
    let v = (+t[d.f] || 0) + +d.d;
    v = d.f === 'weight' ? Math.max(0, Math.round(v * 100) / 100) : Math.max(1, v);
    await store.update('targets', t.id, { [d.f]: v });
  },
  async setReps(d) {
    await saveTarget(d.pid, 'reps', +d.v);
  },
  async moveItem(d) {
    const it = currentItem();
    const wd = +d.wd;
    if (wd === it.weekday) return;
    if (D.planItemsOf(wd).some((x) => x.exercise_id === it.exercise_id)) return toast(`วัน${D.DAY_FULL[wd]}มีท่านี้อยู่แล้ว`);
    // id ผูกกับวัน จึงย้ายด้วยการเพิ่มอันใหม่แล้วลบอันเดิม
    const id = D.planItemId(wd, it.exercise_id);
    st.sheet = { id };
    await store.insert('plan_items', { id, weekday: wd, exercise_id: it.exercise_id, sort: D.planItemsOf(wd).length, who: it.who });
    await store.remove('plan_items', it.id);
    toast(`ย้ายไปวัน${D.DAY_FULL[wd]}แล้ว`);
  },
  async removeItem() {
    const it = currentItem();
    st.sheet = null;
    await store.remove('plan_items', it.id);
    toast('เอาออกจากแผนแล้ว');
  },
};
