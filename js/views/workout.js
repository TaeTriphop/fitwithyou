// หน้าวันนี้: รายการท่าของวัน เลือกเล่นท่าไหนก่อนก็ได้
// กดเร็ว: ปุ่ม "ครบ" บนการ์ด = บันทึกครบทุกเซ็ทด้วยน้ำหนักล่าสุดใน 1 แตะ ; แตะหัวการ์ด = เปิดแผ่นบันทึกละเอียด
import { store, uid } from '../data/store.js';
import { rerender, go } from '../core.js';
import { esc, icon, dot, avatar, thumb, sheet, toast, buzz, clipLinks, refreshBtn, numInput, readNum, minuteChips } from '../ui.js';
import { REST_OPTIONS, restSeconds, startRest, stopRest, clearRest, unlockSound } from '../rest.js';
import * as D from '../domain.js';

// open = ท่าที่เปิดบันทึกอยู่ ; panel = 'add' | 'plan' | null
const st = { date: null, override: null, open: null, panel: null, pickQ: '', pickCat: 'ทั้งหมด', km: {} };
// km = ระยะทางที่พิมพ์ไว้ก่อนกด "เสร็จแล้ว" (ท่า|คน → กม.)
const kmKey = (exId, pid) => `${exId}|${pid}`;

export function enter(p) {
  st.date = p.date;
  st.override = p.plan ?? null;
  st.open = null;
  st.panel = null;
  st.pickQ = '';
  st.pickCat = 'ทั้งหมด';
  st.km = {};
}

const items = () => D.workoutItems(st.date, st.override);
const itemOf = (exId) => items().find((x) => x.exercise_id === exId);
const openItem = () => itemOf(st.open);

// ทุกคนที่เล่นท่านี้บันทึกผลแล้วหรือยัง
function loggedAll(it, session) {
  return !!session && it.who.length > 0 && it.who.every((pid) => D.resultOf(session.id, it.exercise_id, pid));
}
// คนที่ยังไม่ได้บันทึกท่านี้
function missingPeople(it, session) {
  return D.profiles().filter((p) => it.who.includes(p.id) && !(session && D.resultOf(session.id, it.exercise_id, p.id)));
}

const resultId = (sid, exId, pid) => `r-${sid}-${exId}-${pid}`;

async function ensureSession() {
  return (
    D.sessionOf(st.date) ||
    store.insert('sessions', {
      id: `s-${st.date}`,
      date: st.date,
      plan_weekday: D.planWeekdayFor(st.date, st.override),
      extra_items: [],
      finished_at: null,
    })
  );
}

// บันทึกว่าครบทุกเซ็ทตามเป้า (คาร์ดิโอ = ทำครบตามนาที) น้ำหนักใช้ค่าล่าสุดของคนนั้น (targets.weight)
async function saveComplete(exId, pid) {
  stopRest(pid);
  await D.ensureTarget(pid, exId);
  const s = await ensureSession();
  const t = D.targetOrDefault(pid, exId);
  const cardio = D.isCardio(D.exerciseById(exId));
  const r = D.resultOf(s.id, exId, pid);
  const row = {
    weight: +t.weight || 0,
    sets_done: t.sets,
    target_sets: t.sets,
    target_reps: t.reps,
    set_reps: cardio ? null : Array(t.sets).fill(t.reps),
  };
  const km = st.km[kmKey(exId, pid)];
  if (cardio && km) row.distance = km;
  if (r) return store.update('results', r.id, row);
  return store.insert('results', { id: resultId(s.id, exId, pid), session_id: s.id, exercise_id: exId, profile_id: pid, ...row });
}

// แก้จำนวนครั้งของเซ็ทเดียว: change(ค่าเดิมหรือ null, เป้า) คืนค่าใหม่ ; ว่างทุกเซ็ท = ยกเลิกผล
// อ่านค่าปัจจุบันหลัง await เสมอ เพื่อให้กดรัว ๆ แล้วไม่ทับกัน
async function saveSet(exId, pid, i, change) {
  unlockSound();
  await D.ensureTarget(pid, exId);
  const s = await ensureSession();
  const t = D.targetOrDefault(pid, exId);
  const r = D.resultOf(s.id, exId, pid);
  const goal = r ? { sets: r.target_sets, reps: r.target_reps } : t;
  const reps = r ? [...D.setReps(r)] : Array(goal.sets).fill(null);
  const before = reps[i] ?? null;
  reps[i] = change(before, goal.reps);
  // เพิ่งเล่นจบเซ็ท = เริ่มจับเวลาพัก (เซ็ทสุดท้ายหรือล้างเซ็ท = หยุด ; แก้ตัวเลขเดิม = นับต่อ ; บันทึกย้อนหลัง = ไม่จับ)
  if (reps[i] == null || reps.every((n) => n != null)) stopRest(pid);
  else if (before == null && st.date === D.todayISO()) startRest(pid);
  if (reps.every((n) => n == null)) return r && store.remove('results', r.id);
  const row = { set_reps: reps, sets_done: reps.filter((n) => n != null && n >= goal.reps).length };
  if (r) return store.update('results', r.id, row);
  return store.insert('results', { id: resultId(s.id, exId, pid), session_id: s.id, exercise_id: exId, profile_id: pid, weight: +t.weight || 0, target_sets: goal.sets, target_reps: goal.reps, ...row });
}

// บันทึก "ครบทุกเซ็ท" ให้คนที่ยังไม่ได้บันทึก (คนที่บันทึกไว้แล้วไม่ทับ)
async function fillMissing(exId) {
  const it = itemOf(exId);
  if (!it) return;
  const people = missingPeople(it, D.sessionOf(st.date));
  for (const p of people) await saveComplete(exId, p.id);
  if (people.length) buzz();
}

// ---------- การ์ดในรายการ ----------
function card(it, session, people) {
  const ex = D.exerciseById(it.exercise_id);
  const who = people.filter((p) => it.who.includes(p.id));
  const a = `data-ex="${esc(ex.id)}"`;
  const rows = who
    .map((p) => {
      const r = session && D.resultOf(session.id, ex.id, p.id);
      const t = D.targetOrDefault(p.id, ex.id);
      const text = r ? D.resultText(ex, r) : D.targetText(ex, t);
      // ยังไม่บันทึก: บอกคำแนะนำน้ำหนักไว้บนการ์ดเลย (แตะชื่อท่าเพื่อใช้ค่าที่แนะนำ)
      const sug = !r && D.suggest(ex, D.history(ex.id, p.id).filter((e) => e.date < st.date));
      const hint = sug && Math.abs(sug.weight - (+t.weight || 0)) > 0.01 ? `<span class="sug-hint ${sug.dir === 'up' ? 'ok' : 'warn'}">${icon(sug.dir === 'up' ? 'up' : 'down', 12)}แนะนำ ${D.fmtNum(sug.weight)} kg</span>` : '';
      const note = D.noteOf(p.id, ex.id);
      let btn;
      if (!r) btn = `<button type="button" class="quick" data-act="quick" ${a} data-pid="${esc(p.id)}" aria-label="${esc(p.name)} ${D.isCardio(ex) ? 'ครบ' : 'ครบทุกเซ็ท'}">${icon('check', 18)}ครบ</button>`;
      else if (D.isComplete(r)) btn = `<button type="button" class="quick on ok" data-act="open" ${a} aria-label="แก้ผลของ${esc(p.name)}">${icon('check', 18)}ครบ</button>`;
      else btn = `<button type="button" class="quick on warn" data-act="open" ${a} aria-label="แก้ผลของ${esc(p.name)}">${r.sets_done}/${r.target_sets}</button>`;
      return `<div class="person-row">${dot(p)}<span class="who">${esc(p.name)}</span><span class="grow stack-0"><span>${esc(text)}</span>${note ? `<span class="note-line">${esc(note)}</span>` : ''}${hint}</span>${btn}</div>`;
    })
    .join('');
  const tags = [
    who.length && who.length < people.length ? `<span class="tag">เฉพาะ${esc(who[0].name)}</span>` : '',
    it.extra ? '<span class="tag">เฉพาะวันนี้</span>' : '',
  ].join('');
  const noneYet = missingPeople(it, session).length === who.length;
  const both = who.length > 1 && noneYet ? `<button type="button" class="btn-quick-all" data-act="quickAll" ${a}>${icon('check', 18)}${D.isCardio(ex) ? 'ทั้งคู่ครบ' : 'ทั้งคู่ครบทุกเซ็ท'}</button>` : '';
  return `<div class="card ex-card ${loggedAll(it, session) ? 'is-done' : ''}">
    <button type="button" class="ex-head" data-act="open" ${a}>
      ${thumb(ex, 'sm')}<span class="stack-0 grow"><strong class="ex-name">${esc(ex.name)}</strong><span class="muted">${esc(ex.muscles || ex.categories.join(' · '))}</span></span>${icon('next', 18)}
    </button>
    ${tags ? `<div class="row wrap">${tags}</div>` : ''}
    <div class="person-rows">${rows}</div>
    ${both}
  </div>`;
}

export function render() {
  const list = items();
  const session = D.sessionOf(st.date);
  const results = session ? D.resultsOfSession(session.id) : [];
  const people = D.profiles();
  const wd = D.planWeekdayFor(st.date, st.override);
  const started = results.length > 0;
  const title = D.dayTitle(wd);

  const todo = list.filter((it) => !loggedAll(it, session));
  const done = list.filter((it) => loggedAll(it, session));
  const pct = list.length ? Math.round((done.length / list.length) * 100) : 0;

  return `
    <header class="wk-top">
      <a class="icon-btn" href="#/schedule" aria-label="กลับไปตาราง">${icon('back', 22)}</a>
      <div class="stack-0 grow"><span class="muted">วัน${D.DAY_FULL[D.weekdayOf(st.date)]}</span><strong>${st.date === D.todayISO() ? 'วันนี้' : D.fmtDayDate(st.date)}</strong></div>
      ${refreshBtn()}
    </header>
    <div class="notice">
      <p>เล่นแผนวัน${D.DAY_FULL[wd]}${title ? ` · ${esc(title)}` : ''}</p>
      ${started ? '' : '<button type="button" class="btn-link" data-act="choosePlan">เปลี่ยนแผน</button>'}
    </div>
    ${list.length
      ? `<section class="today-sum">
          <div class="row between"><strong>${done.length}/${list.length} ท่า</strong><span class="muted">${done.length ? (todo.length ? `เหลือ ${todo.length} ท่า` : 'ครบทุกท่าแล้ว') : 'แตะ "ครบ" ได้เลย หรือแตะชื่อท่าเพื่อปรับน้ำหนัก/เซ็ท/นาที'}</span></div>
          <div class="progress" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100" aria-label="เล่นแล้ว ${done.length} จาก ${list.length} ท่า"><span style="width:${pct}%"></span></div>
        </section>`
      : `<div class="card center"><h3>แผนวันนี้ยังไม่มีท่า</h3><p class="muted">เลือกเล่นแผนของวันอื่น หรือเพิ่มท่าเองได้เลย</p>
          <button type="button" class="btn-ghost" data-act="choosePlan">เลือกแผนวันอื่น</button></div>`}
    ${todo.map((it) => card(it, session, people)).join('')}
    ${done.length ? `<h3 class="label section-label">เล่นแล้ว</h3>${done.map((it) => card(it, session, people)).join('')}` : ''}
    <button type="button" class="btn-dashed" data-act="openAdd">${icon('plus', 18)}เพิ่มท่าเฉพาะวันนี้</button>
    <div class="bottombar"><button type="button" class="btn grow" data-act="finish">จบวันนี้</button></div>
    ${st.open ? logSheet(list, people, session) : ''}
    ${st.panel === 'add' ? addSheet(list) : ''}
    ${st.panel === 'plan' ? planSheet() : ''}`;
}

// ---------- แผ่นบันทึกของท่า ----------
// เลือกเวลาพักระหว่างเซ็ท (จำไว้ในเครื่องนี้)
function restPicker() {
  const cur = restSeconds();
  const chips = REST_OPTIONS.map((s) => `<button type="button" class="chip-sug ${s === cur ? 'ok' : ''}" data-act="restSet" data-v="${s}" aria-pressed="${s === cur}">${s ? `${s} วิ` : 'ปิด'}</button>`).join('');
  return `<div class="field"><span class="label">จับเวลาพักหลังจบแต่ละเซ็ท (เฉพาะเครื่องนี้)</span><div class="min-chips">${chips}</div></div>`;
}

function personBlock(ex, p, session) {
  const t = D.targetOrDefault(p.id, ex.id);
  const r = session && D.resultOf(session.id, ex.id, p.id);
  const prev = D.lastBefore(ex.id, p.id, st.date);
  const a = `data-pid="${esc(p.id)}"`;
  const same = (x, y) => Math.abs(x - y) < 0.01;

  let weight = '';
  if (D.isWeighted(ex)) {
    const step = D.weightStep(ex);
    const w = +t.weight || 0;
    // ชิปช่วยกรอก: น้ำหนักครั้งก่อน และคำแนะนำ (ก่อนบันทึก = ใช้วันนี้, หลังบันทึก = ตั้งไว้ครั้งหน้า)
    const chips = [];
    if (prev && !same(prev.weight, w)) {
      chips.push(`<button type="button" class="chip-sug" data-act="setW" ${a} data-v="${prev.weight}">ครั้งก่อน ${D.fmtNum(prev.weight)} kg</button>`);
    }
    if (!r) {
      const sug = D.suggest(ex, D.history(ex.id, p.id).filter((e) => e.date < st.date));
      if (sug && !same(sug.weight, w)) {
        chips.push(`<button type="button" class="chip-sug ${sug.dir === 'up' ? 'ok' : 'warn'}" data-act="setW" ${a} data-v="${sug.weight}" title="${esc(sug.text)}">${icon(sug.dir === 'up' ? 'up' : 'down', 14)}แนะนำ ${D.fmtNum(sug.weight)} kg</button>`);
      }
    }
    weight = `<div class="field"><span class="label">น้ำหนัก (ใช้ค่าล่าสุดให้แล้ว)</span>
      <div class="wt">
        <button type="button" data-act="w" ${a} data-d="${-step}" aria-label="ลดน้ำหนัก ${esc(p.name)} ${step} kg">−${D.fmtNum(step)}</button>
        <label class="wt-val"><input type="text" inputmode="decimal" enterkeyhint="done" autocomplete="off" data-change="weight" ${a}
          value="${D.fmtNum(w)}" aria-label="น้ำหนักของ${esc(p.name)} (kg)" onfocus="this.select()" onkeydown="if(event.key==='Enter')this.blur()"><span>kg</span></label>
        <button type="button" data-act="w" ${a} data-d="${step}" aria-label="เพิ่มน้ำหนัก ${esc(p.name)} ${step} kg">+${D.fmtNum(step)}</button>
      </div>
      ${chips.length ? `<div class="row wrap">${chips.join('')}</div>` : ''}
    </div>`;
  }

  // คาร์ดิโอ: ใส่แค่นาที แล้วกดเสร็จ
  const cardio = D.isCardio(ex);
  const km = r ? D.distanceOf(r) : st.km[kmKey(ex.id, p.id)] || 0;
  const run = { target_reps: t.reps, distance: km };
  const minutes = cardio
    ? `<div class="field"><span class="label">กี่นาที (ใช้ค่าล่าสุดให้แล้ว)</span>
      <div class="wt">
        <button type="button" data-act="min" ${a} data-d="-5" aria-label="ลดเวลา ${esc(p.name)} 5 นาที">−5</button>
        <label class="wt-val"><input type="text" inputmode="numeric" enterkeyhint="done" autocomplete="off" data-change="minutes" ${a}
          value="${t.reps}" aria-label="เวลาของ${esc(p.name)} (นาที)" onfocus="this.select()" onkeydown="if(event.key==='Enter')this.blur()"><span>นาที</span></label>
        <button type="button" data-act="min" ${a} data-d="5" aria-label="เพิ่มเวลา ${esc(p.name)} 5 นาที">+5</button>
      </div>
      ${minuteChips(D.CARDIO_MINUTES, t.reps, 'setMin', a)}
      <label class="km-row"><span class="label">ระยะทาง (ไม่ใส่ก็ได้)</span>
        <span class="wt-val">${numInput({ value: km ? D.fmtNum(km) : '', change: `data-change="km" ${a}`, label: `ระยะทางของ${p.name} (กม.)`, decimal: true })}<span>กม.</span></span></label>
      ${km ? `<span class="muted">เร็วเฉลี่ย ${D.speedOf(run)} กม./ชม. · กม.ละ ${D.paceText(run)} นาที</span>` : ''}
      <div class="sets-pick"><button type="button" class="full ${r ? 'on ok' : ''}" data-act="cardioDone" ${a} aria-pressed="${!!r}">${icon('check', 18)}เสร็จแล้ว</button></div>
    </div>`
    : '';

  // ท่าทั่วไป: แถวละเซ็ท แตะตรงกลาง = ครบตามเป้า แล้วแตะตัวเลขเพื่อพิมพ์ที่ทำได้จริง ; − / + = ปรับทีละนิด ; ล้าง = ยกเลิกเซ็ทนั้น
  const goal = r ? { sets: r.target_sets, reps: r.target_reps } : t;
  const unit = D.unitOf(ex);
  const step = D.amountStep(ex);
  const setRows = (r ? D.setReps(r) : Array(goal.sets).fill(null))
    .map((n, i) => {
      const ok = n != null && n >= goal.reps;
      const who = `เซ็ท ${i + 1} ของ${esc(p.name)}`;
      return `<div class="set-row">${n == null ? `<span class="set-no">เซ็ท ${i + 1}</span>` : `<button type="button" class="set-no" data-act="setClear" ${a} data-i="${i}" aria-label="ล้าง${who}">เซ็ท ${i + 1}<span>ล้าง</span></button>`}
        <button type="button" data-act="setAdj" ${a} data-i="${i}" data-d="${-step}" aria-label="ลด${unit} ${who}">−</button>
        ${n == null
          ? `<button type="button" class="set-val" data-act="setTap" ${a} data-i="${i}" aria-label="${who} ยังไม่บันทึก แตะเมื่อครบ ${goal.reps} ${unit}">ครบ ${goal.reps}</button>`
          : `<label class="set-val on ${ok ? 'ok' : 'warn'}">${numInput({ value: n, change: `data-change="setNum" ${a} data-i="${i}"`, label: `${unit}ที่ทำได้ เซ็ท ${i + 1} ของ${p.name}` })}<span>/ ${goal.reps}</span></label>`}
        <button type="button" data-act="setAdj" ${a} data-i="${i}" data-d="${step}" aria-label="เพิ่ม${unit} ${who}">+</button></div>`;
    })
    .join('');

  let after = '';
  if (r) {
    const c = prev && D.comparable(ex, prev) ? D.change(ex, prev, r) : { kind: 'first', text: 'ครั้งแรก' };
    after += `<span class="tag ${{ up: 'ok', try: 'accent', down: 'warn' }[c.kind] || ''}">${esc(c.text)}</span>`;
    const s = D.suggest(ex, D.history(ex.id, p.id).filter((e) => e.date <= st.date));
    if (s && !same(s.weight, t.weight)) after += `<button type="button" class="chip-sug" data-act="applyW" ${a} data-v="${s.weight}">ครั้งหน้าใช้ ${D.fmtNum(s.weight)} kg</button>`;
  }

  const note = D.noteOf(p.id, ex.id);
  return `<div class="person-block">
    <div class="row">${avatar(p, 'sm')}<div class="stack-0 grow"><strong>${esc(p.name)}</strong>
      <span class="muted">${prev ? `ครั้งก่อน ${D.fmtShortDate(prev.date)}: ${esc(D.resultText(ex, prev))}` : 'ครั้งแรกของท่านี้'}</span></div></div>
    ${weight}
    ${cardio ? minutes : `<div class="field"><span class="label">เป้า ${goal.sets} เซ็ท × ${goal.reps} ${unit} · แตะเมื่อครบ ถ้าไม่ครบแตะตัวเลขแล้วพิมพ์ที่ทำได้จริง</span><div class="set-rows">${setRows}</div></div>`}
    ${after ? `<div class="row wrap">${after}</div>` : ''}
    <details class="note">
      <summary>${icon('edit', 14)}<span class="ellipsis">${note ? esc(note) : 'เพิ่มโน้ต เช่น เบาะระดับ 4'}</span></summary>
      <input class="input" data-change="note" ${a} data-ex="${esc(ex.id)}" value="${esc(note)}" placeholder="โน้ตของ${esc(p.name)}" maxlength="80" enterkeyhint="done" aria-label="โน้ตของ${esc(p.name)}">
    </details>
  </div>`;
}

function logSheet(list, people, session) {
  const it = list.find((x) => x.exercise_id === st.open);
  const ex = it && D.exerciseById(it.exercise_id);
  if (!ex) {
    st.open = null;
    return '';
  }
  const who = people.filter((p) => it.who.includes(p.id));
  const missing = missingPeople(it, session);
  const next = list.find((x) => x.exercise_id !== it.exercise_id && !loggedAll(x, session));

  // ปุ่มล่าง (ระยะนิ้วโป้ง): ซ้าย = บันทึกครบให้คนที่ยังไม่บันทึก ; ขวา = ไปท่าถัดไป / จบวันนี้ / ปิด
  const fillLabel = who.length === 1 ? (D.isCardio(ex) ? 'ครบ' : 'ครบทุกเซ็ท') : missing.length > 1 ? 'ทั้งคู่ครบ' : `${esc(missing[0]?.name || '')} ครบ`;
  const left = missing.length ? `<button type="button" class="btn-ghost" data-act="allDone">${icon('check', 18)}${fillLabel}</button>` : '';
  let right;
  if (missing.length) right = '<button type="button" class="btn grow" data-act="closeSheet">ปิด</button>';
  else if (next) right = `<button type="button" class="btn grow" data-act="next" data-ex="${esc(next.exercise_id)}"><span class="ellipsis">ถัดไป: ${esc(D.exerciseById(next.exercise_id).name)}</span>${icon('next', 18)}</button>`;
  else right = '<button type="button" class="btn grow" data-act="finish">ครบทุกท่า · จบวันนี้</button>';

  return sheet({
    title: ex.name,
    sub: ex.muscles || ex.categories.join(' · '),
    body: `
      ${ex.image_url ? `<div class="hero">${thumb(ex, 'lg')}</div>` : ''}
      <div class="row wrap">${clipLinks(ex)}</div>
      ${who.map((p) => personBlock(ex, p, session)).join('')}
      ${D.isCardio(ex) ? '' : restPicker()}
      ${it.extra ? `<button type="button" class="btn-danger" data-act="removeExtra">${icon('trash', 18)}เอาท่านี้ออกจากวันนี้</button>` : ''}`,
    footer: left + right,
  });
}

// ---------- แผ่นเลือกแผน ----------
function planSheet() {
  const cur = D.planWeekdayFor(st.date, st.override);
  const rows = D.DAY_FULL.map((name, i) => {
    const n = D.planItemsOf(i).length;
    if (!n) return '';
    return `<button type="button" class="list-btn ${i === cur ? 'is-on' : ''}" data-act="setPlan" data-wd="${i}" aria-pressed="${i === cur}">
      <span class="stack-0 grow"><strong>แผนวัน${name}</strong><span class="muted">${esc(D.dayTitle(i))} · ${n} ท่า</span></span>
      ${i === cur ? icon('check', 18) : icon('next', 18)}</button>`;
  }).join('');
  return sheet({
    title: 'วันนี้เล่นแผนวันไหน',
    sub: 'เช่น เมื่อวานไม่ได้ไป อยากเล่นแผนของเมื่อวานแทน',
    body: rows || '<p class="muted">ยังไม่มีแผนเลย เพิ่มท่าได้ที่หน้าตาราง</p>',
  });
}

// ---------- แผ่นเพิ่มท่าเฉพาะวันนี้ ----------
function pickResults(list) {
  const inDay = new Set(list.map((i) => i.exercise_id));
  const found = D.searchExercises(st.pickQ, st.pickCat).filter((e) => !inDay.has(e.id)).slice(0, 60);
  if (!found.length) return `<p class="muted">${store.all('exercises').length ? 'ไม่มีท่าอื่นในหมวดนี้' : 'คลังท่ายังว่าง เพิ่มท่าได้ที่แท็บคลังท่า'}</p>`;
  return found
    .map(
      (e) => `<button type="button" class="lib-row" data-act="addExtra" data-id="${esc(e.id)}">${thumb(e, 'sm')}
        <span class="stack-0 grow"><strong>${esc(e.name)}</strong><span class="muted">${esc(e.muscles || e.categories.join(' · '))}</span></span>
        <span class="add-ic">${icon('plus')}</span></button>`,
    )
    .join('');
}

function addSheet(list) {
  const chips = ['ทั้งหมด', ...D.CATEGORIES]
    .map((c) => `<button type="button" class="chip ${st.pickCat === c ? 'on' : ''}" data-act="pickCat" data-c="${c}" aria-pressed="${st.pickCat === c}">${c}</button>`)
    .join('');
  return sheet({
    title: 'เพิ่มท่าเฉพาะวันนี้',
    sub: 'ไม่กระทบแผนหลัก',
    body: `<div class="chips in-sheet" role="group" aria-label="หมวด">${chips}</div>
      <label class="search">${icon('search')}<span class="sr-only">ค้นหาท่า</span>
        <input id="pick-q" type="search" data-input="pick" value="${esc(st.pickQ)}" placeholder="หรือพิมพ์ชื่อท่า" autocomplete="off"></label>
      <div id="pick-results" class="stack-8">${pickResults(list)}</div>`,
  });
}

export const inputs = {
  pick(value) {
    st.pickQ = value;
    const el = document.getElementById('pick-results');
    if (el) el.innerHTML = pickResults(items());
  },
};

export const changes = {
  async note(value, d) {
    await D.saveNote(d.pid, d.ex, value);
  },
  // พิมพ์น้ำหนักเอง (บันทึกตอนออกจากช่อง จึงไม่วาดหน้าใหม่ระหว่างพิมพ์)
  async weight(value, d) {
    const n = readNum(value, { decimal: true });
    if (n == null) {
      toast('ใส่เป็นตัวเลข เช่น 32.5');
      return rerender();
    }
    await setWeight(d.pid, n);
  },
  // พิมพ์นาทีเอง (คาร์ดิโอ)
  async minutes(value, d) {
    const n = readNum(value, { min: 1 });
    if (n == null) {
      toast('ใส่เป็นจำนวนนาที เช่น 30');
      return rerender();
    }
    await setMinutes(d.pid, n);
  },
  // ระยะทาง: ยังไม่กดเสร็จ = จำไว้ก่อน ; กดเสร็จแล้ว = แก้ผลวันนี้ ; ลบจนว่าง = ไม่ระบุ
  async km(value, d) {
    const empty = !String(value).trim();
    const n = empty ? 0 : readNum(value, { min: 0, max: 500, decimal: true });
    if (n == null) {
      toast('ใส่เป็นตัวเลข เช่น 5.2');
      return rerender();
    }
    const exId = st.open;
    st.km[kmKey(exId, d.pid)] = n;
    const s = D.sessionOf(st.date);
    const r = s && D.resultOf(s.id, exId, d.pid);
    // ส่งนาทีไปด้วย: ถ้าฐานข้อมูลยังไม่มีคอลัมน์ distance คำขอจะไม่ว่างเปล่าจน API ตอบ error
    if (r) await store.update('results', r.id, { distance: n || null, target_reps: r.target_reps });
    else rerender();
  },
  // พิมพ์จำนวนที่ทำได้จริงของเซ็ทเดียว (ลบจนว่าง = ล้างเซ็ทนั้น)
  async setNum(value, d) {
    const empty = !String(value).trim();
    const n = empty ? null : readNum(value);
    if (n == null && !empty) {
      toast('ใส่เป็นตัวเลข เช่น 8');
      return rerender();
    }
    await saveSet(st.open, d.pid, +d.i, () => n);
  },
};

export const actions = {
  open(d) {
    st.open = d.ex;
    st.panel = null;
    rerender();
  },
  next(d) {
    st.open = d.ex;
    rerender();
  },
  closeSheet() {
    st.open = null;
    st.panel = null;
    rerender();
  },
  // ปุ่ม "ครบ" บนการ์ด: 1 แตะ = ครบทุกเซ็ทด้วยน้ำหนักล่าสุด
  async quick(d) {
    await saveComplete(d.ex, d.pid);
    buzz();
  },
  async quickAll(d) {
    await fillMissing(d.ex);
  },
  async allDone() {
    await fillMissing(st.open);
  },
  // คาร์ดิโอ: กดเสร็จแล้ว / กดซ้ำเพื่อยกเลิก
  async cardioDone(d) {
    const s = D.sessionOf(st.date);
    const r = s && D.resultOf(s.id, st.open, d.pid);
    if (r) {
      st.km[kmKey(st.open, d.pid)] = D.distanceOf(r); // เผื่อกดยกเลิกพลาด ระยะทางยังอยู่
      await store.remove('results', r.id);
    } else await saveComplete(st.open, d.pid);
    buzz();
  },
  // แตะเซ็ทที่ยังไม่บันทึก = ครบตามเป้า
  async setTap(d) {
    buzz();
    await saveSet(st.open, d.pid, +d.i, (n, goal) => n ?? goal);
  },
  async setClear(d) {
    await saveSet(st.open, d.pid, +d.i, () => null);
  },
  async setMin(d) {
    await setMinutes(d.pid, +d.v);
  },
  // − / + : เริ่มนับจากเป้า
  async setAdj(d) {
    await saveSet(st.open, d.pid, +d.i, (n, goal) => Math.max(0, (n ?? goal) + +d.d));
  },
  // น้ำหนักที่ปรับ = น้ำหนักที่ใช้ครั้งหน้าด้วย และแก้ผลวันนี้ให้ตรง
  async w(d) {
    const t = await D.ensureTarget(d.pid, st.open);
    await setWeight(d.pid, (+t.weight || 0) + +d.d);
  },
  async min(d) {
    await setMinutes(d.pid, D.targetOrDefault(d.pid, st.open).reps + +d.d);
  },
  async setW(d) {
    await setWeight(d.pid, +d.v);
  },
  async applyW(d) {
    await setWeight(d.pid, +d.v, true);
    toast('ตั้งน้ำหนักครั้งหน้าแล้ว');
  },
  choosePlan() {
    st.panel = 'plan';
    st.open = null;
    rerender();
  },
  async setPlan(d) {
    const wd = +d.wd;
    const s = D.sessionOf(st.date);
    st.panel = null;
    if (s) await store.update('sessions', s.id, { plan_weekday: wd });
    else {
      st.override = wd;
      rerender();
    }
  },
  pickCat(d) {
    st.pickCat = d.c;
    rerender();
  },
  openAdd() {
    st.panel = 'add';
    st.open = null;
    st.pickQ = '';
    rerender();
  },
  async addExtra(d) {
    const people = D.profiles();
    await ensureSession();
    for (const p of people) await D.ensureTarget(p.id, d.id);
    // รายการนี้เก็บเป็นก้อนเดียว ดึงของล่าสุดมารวมก่อน ไม่ให้ทับท่าที่อีกเครื่องเพิ่งเพิ่ม
    await store.sync({ fresh: true }).catch(() => {});
    const s = D.sessionOf(st.date);
    const extras = s.extra_items || [];
    if (!itemOf(d.id)) await store.update('sessions', s.id, { extra_items: [...extras, { id: uid(), exercise_id: d.id, who: people.map((p) => p.id) }] });
    st.panel = null;
    st.open = d.id;
    rerender();
  },
  async removeExtra() {
    const it = openItem();
    if (!D.sessionOf(st.date) || !it?.extra) return;
    await store.sync({ fresh: true }).catch(() => {});
    const s = D.sessionOf(st.date);
    const has = D.resultsOfSession(s.id).some((r) => r.exercise_id === it.exercise_id);
    if (has && !confirm('ท่านี้บันทึกผลแล้ว เอาออกพร้อมผลเลยไหม?')) return;
    await store.removeWhere('results', (r) => r.session_id === s.id && r.exercise_id === it.exercise_id);
    st.open = null;
    await store.update('sessions', s.id, { extra_items: (s.extra_items || []).filter((x) => x.id !== it.id) });
  },
  async finish() {
    clearRest();
    const s = D.sessionOf(st.date);
    const has = s && D.resultsOfSession(s.id).length > 0;
    st.open = null;
    if (has) await store.update('sessions', s.id, { finished_at: new Date().toISOString() });
    toast(has ? 'บันทึกการเล่นแล้ว ดูการพัฒนาได้ที่แท็บภาพรวม' : 'วันนี้ยังไม่ได้บันทึกท่าไหน');
    go('#/schedule');
  },
};

// นาทีของคาร์ดิโอ: จำเป็นค่าครั้งหน้า และแก้ผลวันนี้ให้ตรง
async function setMinutes(pid, value) {
  const reps = Math.max(1, value);
  const exId = st.open;
  const t = await D.ensureTarget(pid, exId);
  const s = D.sessionOf(st.date);
  const r = s && D.resultOf(s.id, exId, pid);
  // แก้หน้าจอทั้งสองอย่างพร้อมกัน ไม่รอเน็ตคั่นกลาง ไม่อย่างนั้นหน้าจะวาดใหม่ตอนกำลังพิมพ์ช่องถัดไป
  const saved = store.update('targets', t.id, { reps, sets: 1 });
  if (r) store.update('results', r.id, { target_reps: reps, sets_done: 1, target_sets: 1, weight: 0, set_reps: null });
  await saved;
}

async function setWeight(pid, value, nextOnly = false) {
  const weight = Math.max(0, Math.round(value * 100) / 100);
  const exId = st.open; // จำไว้ก่อน เผื่อปิดแผ่นระหว่างรอ
  const t = await D.ensureTarget(pid, exId);
  const s = D.sessionOf(st.date);
  const r = !nextOnly && s && D.resultOf(s.id, exId, pid);
  const saved = store.update('targets', t.id, { weight });
  if (r) store.update('results', r.id, { weight });
  await saved;
}
