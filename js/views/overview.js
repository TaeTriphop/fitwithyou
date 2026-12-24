// แท็บ "ภาพรวม": เห็นว่าคุณกับแฟนพัฒนาขึ้นแค่ไหน (หน้านี้เทียบครั้งแรกกับครั้งล่าสุดเสมอ ส่วนเทียบกับครั้งก่อนดูได้ในหน้ารายท่า)
import { store } from '../data/store.js';
import { rerender } from '../core.js';
import { esc, icon, dot, avatar, thumb, refreshBtn } from '../ui.js';
import * as D from '../domain.js';

const st = { range: 'all', metric: 'km' }; // metric = ตัวเลขในกราฟของคาร์ดิโอที่มีระยะทาง
const BADGE = { up: 'ok', try: 'accent', down: 'warn', same: '' };
const RANGES = [
  ['1m', '1 เดือน'],
  ['3m', '3 เดือน'],
  ['all', 'ทั้งหมด'],
];

function seg(name, options, value) {
  return `<div class="seg seg-btns" role="group">${options
    .map(([k, l]) => `<button type="button" class="${value === k ? 'on' : ''}" data-act="${name}" data-k="${k}" aria-pressed="${value === k}">${l}</button>`)
    .join('')}</div>`;
}

// ---------- การ์ดของแต่ละคน ----------
function personCard(p) {
  const { tally, total } = D.personSummary(p.id);
  const rest = [['ยังเล่นไม่ครบ', tally.try], ['เท่าเดิม', tally.same], ['ลดลง', tally.down]].filter(([, n]) => n).map(([l, n]) => `${l} ${n}`).join(' · ');
  return `<section class="person-card">
    <div class="row">${avatar(p, 'sm')}<strong class="grow ellipsis">${esc(p.name)}</strong></div>
    ${total
      ? `<span class="big-line"><strong class="big ${tally.up ? 'ok' : ''}">${tally.up}</strong> <span class="muted">จาก ${total} ท่า</span></span>
        <strong>ดีขึ้นจากครั้งแรก</strong>
        ${rest ? `<span class="muted">${rest}</span>` : ''}`
      : '<strong class="big">—</strong><span class="muted">เล่นท่าเดิม 2 ครั้งขึ้นไป จะเห็นผลที่นี่</span>'}
  </section>`;
}

// ---------- สรุปเดือนนี้ ----------
function monthCard() {
  const today = D.todayISO();
  const monthStart = today.slice(0, 8) + '01';
  const days = D.daysPlayedBetween(monthStart, today);
  const prs = D.personalRecords().filter((r) => r.date >= monthStart);
  const latest = prs
    .slice(0, 3)
    .map((r) => `<div class="cmp-row">${dot(r.p)}<span class="grow">${esc(r.p.name)} · ${esc(r.ex.name)}</span><strong>${esc(r.text)}</strong></div>`)
    .join('');
  return `<section class="card">
    <h3>เดือน${D.MONTH_FULL[D.parseISO(today).getMonth()]} ไปยิม ${days} วัน</h3>
    ${latest ? `<span class="muted">สถิติใหม่ ${prs.length} ครั้ง${prs.length > 3 ? ' (ล่าสุด 3 ครั้ง)' : ''}</span><div class="stack-6">${latest}</div>` : ''}
  </section>`;
}

// ---------- รายท่า ----------
function exerciseRows(people) {
  const cards = [];
  for (const ex of store.all('exercises')) {
    let latest = '';
    const lines = people
      .map((p) => {
        const h = D.progressOf(ex, p.id);
        if (!h.length) return '';
        const cur = h[h.length - 1];
        if (cur.date > latest) latest = cur.date;
        const base = D.baselineOf(h);
        const c = h.length > 1 ? D.change(ex, base, cur) : null;
        const text = (e) => (D.isCardio(ex) ? D.resultText(ex, e) : D.metricText(ex, D.metricOf(ex, e)));
        const now = text(cur);
        const first = text(base);
        const sub = [c && first !== now ? `เริ่มที่ ${first}` : '', D.isComplete(cur) ? '' : `ครบ ${cur.sets_done}/${cur.target_sets} เซ็ท`].filter(Boolean).join(' · ');
        return `<div class="cmp-row">${dot(p)}<span class="who">${esc(p.name)}</span>
          <span class="stack-0 grow"><strong>${esc(now)}</strong>${sub ? `<span class="muted">${esc(sub)}</span>` : ''}</span>
          <span class="tag ${c ? BADGE[c.kind] : ''}">${c ? esc(c.text) : 'เพิ่งเริ่ม'}</span></div>`;
      })
      .join('');
    if (lines) {
      cards.push({
        latest,
        html: `<a class="card ex-card is-btn" href="#/overview/ex/${ex.id}">
          <span class="row">${thumb(ex, 'sm')}<strong class="ex-name grow">${esc(ex.name)}</strong>${icon('next', 18)}</span>
          <span class="stack-6">${lines}</span></a>`,
      });
    }
  }
  return cards.sort((a, b) => (a.latest < b.latest ? 1 : -1)).map((c) => c.html).join('');
}

function overview() {
  const people = D.profiles();
  if (!store.all('results').length) {
    return `<header class="page-head"><h1>ภาพรวม</h1>${refreshBtn()}</header>
      <div class="empty"><p>ยังไม่มีผลการเล่น พอบันทึกครั้งแรก ที่นี่จะบอกว่าคุณกับแฟนแข็งแรงขึ้นแค่ไหน</p><a class="btn-ghost" href="#/schedule">ไปหน้าตาราง</a></div>`;
  }
  return `
    <header class="page-head"><h1>ภาพรวม</h1>${refreshBtn()}</header>
    <div class="person-cards">${people.map(personCard).join('')}</div>
    ${monthCard()}
    <div class="stack-0"><h2>รายท่า</h2><span class="muted">ผลล่าสุด เทียบกับครั้งแรก · แตะเพื่อดูกราฟและประวัติ</span></div>
    ${exerciseRows(people)}
  `;
}

// ตัวเลขที่ใช้วาดกราฟ: คาร์ดิโอที่มีระยะทางเลือกได้ 3 แบบ
const CARDIO_METRICS = {
  km: { name: 'ระยะทาง', unit: 'ระยะทาง (กม.)', of: D.distanceOf, suffix: 'กม.' },
  speed: { name: 'ความเร็ว', unit: 'ความเร็ว (กม./ชม.)', of: D.speedOf, suffix: 'กม./ชม.' },
  min: { name: 'เวลา', unit: 'เวลา (นาที)', of: (r) => r.target_reps, suffix: 'นาที' },
};
function metricFor(ex, hasKm) {
  if (hasKm) {
    const m = CARDIO_METRICS[st.metric];
    const text = (v) => `${D.fmtNum(v)} ${m.suffix}`;
    // แสดงผลต่างของตัวเลขที่เลือกตรง ๆ ให้ตรงกับกราฟ
    const change = (base, cur) => {
      const n = Math.round((m.of(cur) - m.of(base)) * 100) / 100;
      return n ? { kind: n > 0 ? 'up' : 'down', text: `${n > 0 ? '▲ +' : '▼ −'}${text(Math.abs(n))}` } : { kind: 'same', text: 'เท่าเดิม' };
    };
    // เวลามากขึ้นหรือน้อยลงไม่ได้แปลว่าดีหรือแย่ จึงไม่ใส่สี
    return { ...m, text, change: st.metric === 'min' ? (a, b) => ({ ...change(a, b), kind: 'same' }) : change };
  }
  return {
    unit: D.isCardio(ex) ? 'เวลา (นาที)' : D.isWeighted(ex) ? 'น้ำหนัก (kg)' : `${D.unitOf(ex)}ที่ทำได้รวมทุกเซ็ท`,
    of: (r) => D.metricOf(ex, r),
    text: (v) => D.metricText(ex, v),
    change: (base, cur) => D.change(ex, base, cur),
  };
}

// ---------- กราฟเส้น ----------
function chart(ex, series, m) {
  const dates = [...new Set(series.flatMap((s) => s.h.map((e) => e.date)))].sort();
  if (!dates.length) return '';
  const W = 340, H = 190, L = 40, R = 14, T = 14, B = 28;
  const vals = series.flatMap((s) => s.h.map(m.of));
  let min = Math.min(...vals);
  let max = Math.max(...vals);
  if (min === max) {
    min = Math.max(0, min - 1);
    max += 1;
  }
  const pad = (max - min) * 0.15;
  min = Math.max(0, min - pad);
  max += pad;
  const x = (d) => (dates.length === 1 ? (L + W - R) / 2 : L + (dates.indexOf(d) * (W - L - R)) / (dates.length - 1));
  const y = (v) => T + (H - T - B) * (1 - (v - min) / (max - min));
  const fmt = (v) => (max - min < 4 ? String(Math.round(v * 10) / 10) : D.fmtNum(Math.round(v * 2) / 2));
  const grid = [min, (min + max) / 2, max]
    .map((v) => `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" class="grid"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end" class="axis">${fmt(v)}</text>`)
    .join('');
  const lines = series
    .map(({ p, h }) => {
      const pts = h.map((e) => `${x(e.date).toFixed(1)},${y(m.of(e)).toFixed(1)}`).join(' ');
      const dots = h
        .map((e) => `<circle cx="${x(e.date).toFixed(1)}" cy="${y(m.of(e)).toFixed(1)}" r="5" stroke="${esc(p.color)}" stroke-width="2.5" fill="${D.isComplete(e) ? esc(p.color) : 'var(--surface)'}"/>`)
        .join('');
      return `<polyline points="${pts}" fill="none" stroke="${esc(p.color)}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>${dots}`;
    })
    .join('');
  const xl = `<text x="${L}" y="${H - 6}" class="axis">${D.fmtShortDate(dates[0])}</text>${dates.length > 1 ? `<text x="${W - R}" y="${H - 6}" text-anchor="end" class="axis">${D.fmtShortDate(dates[dates.length - 1])}</text>` : ''}`;
  const { unit } = m;
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="กราฟ${unit} ${esc(ex.name)}">${grid}${lines}${xl}</svg>
    <div class="row wrap legend">
      ${series.map(({ p }) => `<span class="row tight">${dot(p)}${esc(p.name)}</span>`).join('')}
      ${D.isCardio(ex) ? '' : '<span class="row tight"><span class="pt full"></span>ครบเซ็ท</span><span class="row tight"><span class="pt"></span>ไม่ครบ</span>'}
      <span class="muted">${unit}</span>
    </div>`;
}

function detail(exId) {
  const ex = D.exerciseById(exId);
  const back = `<a class="icon-btn" href="#/overview" aria-label="กลับไปภาพรวม">${icon('back', 22)}</a>`;
  if (!ex) return `<header class="page-head start">${back}</header><div class="empty"><p>ไม่พบท่านี้</p></div>`;
  const today = D.todayISO();
  const since = st.range === '1m' ? D.addDays(today, -31) : st.range === '3m' ? D.addDays(today, -92) : '';
  const series = D.profiles()
    .map((p) => ({ p, h: D.history(ex.id, p.id).filter((e) => e.date >= since) }))
    .filter((s) => s.h.length);
  // กราฟและสรุปใช้เฉพาะผลที่เทียบกันได้ ส่วนประวัติแสดงทุกครั้ง
  const hasKm = D.isCardio(ex) && series.some((s) => s.h.some(D.distanceOf));
  const m = metricFor(ex, hasKm);
  const usable = (e) => D.comparable(ex, e) && (!hasKm || st.metric === 'min' || D.distanceOf(e));
  const graph = series.map(({ p, h }) => ({ p, h: h.filter(usable) })).filter((s) => s.h.length);

  const summary = graph
    .map(({ p, h }) => {
      const cur = h[h.length - 1];
      const best = Math.max(...h.map(m.of));
      const c = h.length > 1 ? m.change(h[0], cur) : null;
      return `<div class="cmp-row">${dot(p)}<span class="who">${esc(p.name)}</span>
        <span class="grow">${h.length > 1 ? `${esc(m.text(m.of(h[0])))} <span class="muted">→</span> ` : ''}<strong>${esc(m.text(m.of(cur)))}</strong>
        <span class="muted"> · สูงสุด ${esc(m.text(best))}</span></span>
        ${c ? `<span class="tag ${BADGE[c.kind]}">${esc(c.text)}</span>` : '<span class="tag">เริ่มแล้ว</span>'}</div>`;
    })
    .join('');

  const hist = series
    .map(({ p, h }) => {
      const rows = h
        .map((e, i) => {
          const c = i && D.comparable(ex, h[i - 1]) ? D.change(ex, h[i - 1], e) : null;
          return `<div class="hist-row"><span class="muted hist-date">${D.fmtShortDate(e.date)}</span><span class="grow">${esc(D.resultText(ex, e))}</span>${c ? `<span class="tag ${BADGE[c.kind]}">${esc(c.text)}</span>` : i ? '' : '<span class="tag">ครั้งแรก</span>'}</div>`;
        })
        .reverse()
        .join('');
      return `<section class="card"><div class="row">${avatar(p, 'sm')}<strong class="grow">${esc(p.name)}</strong><span class="muted">${h.length} ครั้ง · เทียบกับครั้งก่อนหน้า</span></div><div class="hist">${rows}</div></section>`;
    })
    .join('');

  return `
    <header class="page-head start">${back}
      <div class="stack-0 grow"><span class="muted">${esc(ex.muscles || ex.categories.join(' · '))}</span><h1 class="h-md">${esc(ex.name)}</h1></div>
    </header>
    ${seg('range', RANGES, st.range)}
    ${series.length
      ? `<section class="card">${hasKm ? seg('metric', Object.entries(CARDIO_METRICS).map(([k, v]) => [k, v.name]), st.metric) : ''}${chart(ex, graph, m)}<div class="stack-6">${summary}</div></section>${hist}`
      : '<div class="empty"><p>ยังไม่มีผลของท่านี้ในช่วงนี้</p></div>'}
  `;
}

export function render(p) {
  return p.ex ? detail(p.ex) : overview();
}

export const actions = {
  metric(d) {
    st.metric = d.k;
    rerender();
  },
  range(d) {
    st.range = d.k;
    rerender();
  },
};
