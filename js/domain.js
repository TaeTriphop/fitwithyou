// ตรรกะของแอพ: วันที่, แผน, ผลการเล่น, การเปรียบเทียบ, ท่าทดแทน, การค้นหา
import { store } from './data/store.js';

export const DAY_SHORT = ['จ', 'อ', 'พ', 'พฤ', 'ศ', 'ส', 'อา'];
export const DAY_FULL = ['จันทร์', 'อังคาร', 'พุธ', 'พฤหัสบดี', 'ศุกร์', 'เสาร์', 'อาทิตย์'];
export const MONTH_SHORT = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
export const MONTH_FULL = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];
export const CATEGORIES = ['หลัง', 'อก', 'ไหล่', 'แขน', 'ขา', 'ก้น', 'ท้อง', 'คาร์ดิโอ'];

const SYNONYMS = {
  หลัง: 'back lat ปีก หลังบน หลังล่าง',
  อก: 'chest หน้าอก pec',
  ไหล่: 'shoulder delt บ่า',
  แขน: 'arm biceps triceps ไบเซ็ป ไตรเซ็ป แขนหน้า แขนหลัง ปลายแขน',
  ขา: 'leg legs quad hamstring ต้นขา ขาหน้า ขาหลัง น่อง calf',
  ก้น: 'glute glutes บั้นท้าย สะโพก booty butt',
  ท้อง: 'abs core แกนกลาง พุง หน้าท้อง',
  คาร์ดิโอ: 'cardio วิ่ง เผาผลาญ แอโรบิก',
};

// ---------- วันที่ (YYYY-MM-DD ตามเวลาเครื่อง, จันทร์ = 0) ----------
export function iso(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
export function parseISO(s) {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}
export function addDays(s, n) {
  const d = parseISO(s);
  d.setDate(d.getDate() + n);
  return iso(d);
}
export const todayISO = () => iso(new Date());
export const weekdayOf = (s) => (parseISO(s).getDay() + 6) % 7;
export const weekStartOf = (s) => addDays(s, -weekdayOf(s));
export function fmtShortDate(s) {
  const d = parseISO(s);
  return `${d.getDate()} ${MONTH_SHORT[d.getMonth()]}`;
}
export const fmtDayDate = (s) => `${DAY_FULL[weekdayOf(s)]} ${fmtShortDate(s)}`;
export const fmtNum = (n) => String(Math.round((+n || 0) * 100) / 100);

// ---------- ข้อมูลพื้นฐาน ----------
export const profiles = () => [...store.all('profiles')].sort((a, b) => a.sort - b.sort);
export const profileById = (id) => store.all('profiles').find((p) => p.id === id);
export const exerciseById = (id) => store.all('exercises').find((e) => e.id === id);
// คาร์ดิโอ (เช่น วิ่ง) บันทึกเป็นนาทีอย่างเดียว ไม่มีเซ็ท/ครั้ง
// อยู่หมวดคาร์ดิโอหมวดเดียว = ใช่เสมอ (แม้ท่าเก่าจะตั้งแบบอื่นไว้) ; มีหมวดอื่นด้วย = ใช่เมื่อเลือกจับเวลาเป็นนาที
export const CARDIO = 'คาร์ดิโอ';
export const isCardioOnly = (categories) => categories.length === 1 && categories[0] === CARDIO;
export const isCardio = (ex) => {
  const cats = ex?.categories || [];
  return isCardioOnly(cats) || (cats.includes(CARDIO) && ex.kind === 'time' && ex.unit === 'นาที');
};
export const isWeighted = (ex) => ex.kind === 'weight' && !isCardio(ex);
const kindUnit = (ex) => (ex.kind === 'time' ? ex.unit || 'วิ' : 'ครั้ง');
export const unitOf = (ex) => (isCardio(ex) ? 'นาที' : kindUnit(ex));
export const amountStep = (ex) => (isCardio(ex) || unitOf(ex) === 'วิ' ? 5 : 1);
export const CARDIO_MINUTES = [15, 30, 45, 60]; // ปุ่มลัดนาทีของคาร์ดิโอ
// ขยับน้ำหนักทีละเท่าไร เดาจากอุปกรณ์/ชื่อท่า: ดัมเบล 1 kg, เครื่อง/เคเบิล 5 kg, ที่เหลือ (บาร์, แผ่นน้ำหนัก) 2.5 kg
export function weightStep(ex) {
  const s = `${ex?.equipment || ''} ${ex?.name || ''}`.toLowerCase();
  if (/ดัมเบล|ดัมเบลล์|dumbbell|เคตเทิล|kettlebell/.test(s)) return 1;
  if (/เครื่อง|machine|เคเบิล|cable|สลิง|รอก|pulldown|press machine/.test(s)) return 5;
  return 2.5;
}

// ---------- เป้าหมายรายคน (ใช้กับท่านั้นทุกวัน) ----------
export function defaultTarget(ex) {
  if (isCardio(ex)) return { weight: 0, sets: 1, reps: 20 };
  if (ex?.kind === 'time') return ex.unit === 'นาที' ? { weight: 0, sets: 1, reps: 20 } : { weight: 0, sets: 3, reps: 30 };
  return { weight: 0, sets: 3, reps: ex?.kind === 'reps' ? 10 : 12 };
}
export function getTarget(pid, exId) {
  return store.all('targets').find((t) => t.profile_id === pid && t.exercise_id === exId);
}
export function targetOrDefault(pid, exId) {
  const ex = exerciseById(exId);
  const t = getTarget(pid, exId) || { ...defaultTarget(ex), profile_id: pid, exercise_id: exId };
  // เป้าเก่าของคาร์ดิโออาจมีหลายเซ็ทหรือมีน้ำหนักค้างอยู่
  return isCardio(ex) ? { ...t, weight: 0, sets: 1 } : t;
}
export async function ensureTarget(pid, exId, base) {
  const t = getTarget(pid, exId);
  if (t) return t;
  return store.insert('targets', { id: `t-${pid}-${exId}`, profile_id: pid, exercise_id: exId, ...(base || defaultTarget(exerciseById(exId))) });
}
export function targetText(ex, t) {
  const u = unitOf(ex);
  if (isCardio(ex)) return `${t.reps} ${u}`;
  const sets = ex.kind === 'time' && t.sets === 1 ? `${t.reps} ${u}` : `${t.sets} เซ็ท × ${t.reps} ${u}`;
  return isWeighted(ex) ? `${fmtNum(t.weight)} kg · ${sets}` : sets;
}

// ---------- โน้ตรายคนต่อท่า ----------
export function noteOf(pid, exId) {
  return store.all('exercise_notes').find((n) => n.profile_id === pid && n.exercise_id === exId)?.note || '';
}
export async function saveNote(pid, exId, note) {
  const row = store.all('exercise_notes').find((n) => n.profile_id === pid && n.exercise_id === exId);
  const value = note.trim();
  if (row) await store.update('exercise_notes', row.id, { note: value }, { silent: true });
  else if (value) await store.insert('exercise_notes', { id: `n-${pid}-${exId}`, profile_id: pid, exercise_id: exId, note: value }, { silent: true });
}

// ---------- แผนประจำสัปดาห์ ----------
// ของชิ้นเดียวกันใช้ id เดียวกันทุกเครื่อง (แผน = วัน+ท่า, วันเล่น = วันที่, ผล = วันเล่น+ท่า+คน, เป้า/โน้ต = คน+ท่า)
// สองเครื่องเพิ่มพร้อมกันจึงไม่ซ้ำและไม่พัง เพราะ API ข้าม id ที่มีอยู่แล้ว
export const planItemId = (wd, exId) => `pl-${wd}-${exId}`;
export const planItemsOf = (wd) =>
  store
    .all('plan_items')
    .filter((i) => i.weekday === wd && exerciseById(i.exercise_id))
    .sort((a, b) => a.sort - b.sort || (a.created_at < b.created_at ? -1 : 1));

export function autoTitle(items) {
  const cats = [];
  for (const it of items) for (const c of exerciseById(it.exercise_id)?.categories || []) if (!cats.includes(c)) cats.push(c);
  return cats.slice(0, 3).join(' + ');
}
export const dayTitle = (wd) => autoTitle(planItemsOf(wd));

// ---------- วันที่เล่นจริง ----------
export const sessionOf = (date) => store.all('sessions').find((s) => s.date === date);
export const resultsOfSession = (sid) => store.all('results').filter((r) => r.session_id === sid);

// วันนี้ใช้แผนของวันไหน (เลือกเล่นแผนวันอื่นได้)
export function planWeekdayFor(date, override) {
  const s = sessionOf(date);
  if (s && s.plan_weekday != null) return s.plan_weekday;
  return override ?? weekdayOf(date);
}

// ท่าที่จะเล่นจริง = แผนของวันที่เลือก + ท่าที่เพิ่มเฉพาะวันนี้
export function workoutItems(date, override) {
  const wd = planWeekdayFor(date, override);
  const s = sessionOf(date);
  const valid = new Set(store.all('profiles').map((p) => p.id));
  const planned = planItemsOf(wd);
  const extras = (s?.extra_items || []).map((x) => ({ ...x, extra: true }));
  const seen = new Set();
  return [...planned, ...extras]
    .filter((it) => {
      if (seen.has(it.exercise_id) || !exerciseById(it.exercise_id)) return false;
      seen.add(it.exercise_id);
      return true;
    })
    .map((it) => ({ ...it, who: (it.who || []).filter((id) => valid.has(id)) }));
}

// ---------- ผลการเล่น (1 แถว ต่อ คน ต่อ ท่า ต่อ วัน) ----------
export function resultOf(sessionId, exId, pid) {
  return store.all('results').find((r) => r.session_id === sessionId && r.exercise_id === exId && r.profile_id === pid);
}
export const isComplete = (r) => r.sets_done >= r.target_sets;

// set_reps = จำนวนครั้งที่ทำได้จริงในแต่ละเซ็ท เช่น [12, 8, null] (null = ยังไม่ได้เล่นเซ็ทนั้น)
// ผลเก่าไม่มีค่านี้ รู้แค่ว่าครบกี่เซ็ท จึงเดาจาก sets_done
export const setReps = (r) =>
  Array.isArray(r.set_reps) ? r.set_reps : Array.from({ length: r.target_sets }, (_, i) => (i < r.sets_done ? r.target_reps : null));
export const totalReps = (r) => setReps(r).reduce((sum, n) => sum + (n || 0), 0);
// รู้จำนวนครั้งจริงแน่ ๆ ไหม (ผลเก่าที่เล่นไม่ครบ ไม่รู้ว่าเซ็ทที่ขาดทำได้กี่ครั้ง)
const knowsReps = (r) => Array.isArray(r.set_reps) || isComplete(r);

// ---------- ระยะทางของคาร์ดิโอ (กม. ไม่ใส่ก็ได้) ----------
export const distanceOf = (r) => +r.distance || 0;
export const speedOf = (r) => (distanceOf(r) && r.target_reps ? Math.round((distanceOf(r) / (r.target_reps / 60)) * 10) / 10 : 0); // กม./ชม.
// เวลาต่อ 1 กม. เช่น "6:30"
export function paceText(r) {
  const sec = Math.round((r.target_reps * 60) / distanceOf(r));
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
}
// ครั้งแรกที่ใช้เทียบ: ถ้าครั้งล่าสุดมีระยะทาง ให้เทียบกับครั้งแรกที่มีระยะทางเหมือนกัน (ผลเก่ามีแต่นาที)
export function baselineOf(h) {
  const cur = h[h.length - 1];
  return (distanceOf(cur) && h.slice(0, -1).find(distanceOf)) || h[0];
}

export function resultText(ex, r) {
  const sets = `${r.sets_done}/${r.target_sets} เซ็ท`;
  // ผลเก่าของคาร์ดิโอที่เคยบันทึกเป็นเซ็ท แสดงตามที่บันทึกไว้จริง
  if (isCardio(ex)) return r.target_sets > 1 ? `${sets} × ${r.target_reps} ${kindUnit(ex)}` : `${r.target_reps} ${unitOf(ex)}${distanceOf(r) ? ` · ${fmtNum(r.distance)} กม. · ${speedOf(r)} กม./ชม.` : ''}`;
  const kg = isWeighted(ex) ? `${fmtNum(r.weight)} kg · ` : '';
  // ทำได้ไม่ตรงเป้า: บอกจำนวนครั้งจริงของแต่ละเซ็ท
  if (Array.isArray(r.set_reps) && r.set_reps.some((n) => n !== r.target_reps)) {
    return `${kg}${sets} (${r.set_reps.map((n) => n ?? '–').join(', ')} ${unitOf(ex)})`;
  }
  return kg ? kg + sets : `${sets} × ${r.target_reps} ${unitOf(ex)}`;
}

// ประวัติของคนหนึ่งในท่าหนึ่ง เรียงจากเก่าไปใหม่
export function history(exId, pid) {
  const dates = new Map(store.all('sessions').map((s) => [s.id, s.date]));
  return store
    .all('results')
    .filter((r) => r.exercise_id === exId && r.profile_id === pid && dates.has(r.session_id))
    .map((r) => ({ ...r, weight: +r.weight || 0, date: dates.get(r.session_id) }))
    .sort((a, b) => (a.date < b.date ? -1 : 1));
}
export function lastBefore(exId, pid, date) {
  const h = history(exId, pid).filter((e) => e.date < date);
  return h[h.length - 1] || null;
}

// ประวัติที่เอามาเทียบกันได้: ตัดผลเก่าของคาร์ดิโอที่บันทึกเป็นเซ็ทออก (คนละหน่วยกับนาที)
export const comparable = (ex, r) => !(isCardio(ex) && r.target_sets > 1);
export const progressOf = (ex, pid) => history(ex.id, pid).filter((r) => comparable(ex, r));

// คำแนะนำครั้งหน้า: ดูจาก 2 ครั้งล่าสุด
export function suggest(ex, h) {
  if (!isWeighted(ex) || h.length < 2) return null;
  const [a, b] = h.slice(-2);
  if (a.weight !== b.weight) return null;
  const step = weightStep(ex);
  if (isComplete(a) && isComplete(b)) return { text: `ครบ 2 ครั้งติดแล้ว ลองเพิ่มเป็น ${fmtNum(b.weight + step)} kg`, weight: b.weight + step, dir: 'up' };
  if (!isComplete(a) && !isComplete(b) && b.weight >= step) return { text: `ไม่ครบ 2 ครั้งติด ลองลดเป็น ${fmtNum(b.weight - step)} kg`, weight: b.weight - step, dir: 'down' };
  return null;
}

// ---------- ค้นหาท่า ----------
export function searchExercises(q, cat) {
  const words = (q || '').trim().toLowerCase().split(/\s+/).filter(Boolean);
  const rank = (e) => {
    const i = CATEGORIES.indexOf(e.categories[0]);
    return i < 0 ? 99 : i;
  };
  return store
    .all('exercises')
    .filter((e) => {
      if (cat && cat !== 'ทั้งหมด' && !e.categories.includes(cat)) return false;
      if (!words.length) return true;
      const hay = [e.name, e.muscles, e.equipment, ...e.categories.map((c) => `${c} ${SYNONYMS[c] || ''}`)].join(' ').toLowerCase();
      return words.every((w) => hay.includes(w));
    })
    .sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
}

// ---------- ภาพรวม ----------
// ตัวเลขหลักของท่า: ใช้น้ำหนัก = kg, คาร์ดิโอ = นาที, ที่เหลือ = จำนวนครั้ง (หรือเวลา) ที่ทำได้จริงรวมทุกเซ็ท
export const metricOf = (ex, r) => (isWeighted(ex) ? +r.weight || 0 : isCardio(ex) ? r.target_reps : totalReps(r));
export const metricText = (ex, v) => (isWeighted(ex) ? `${fmtNum(v)} kg` : isCardio(ex) ? `${v} ${unitOf(ex)}` : `รวม ${v} ${unitOf(ex)}`);

// เทียบ cur กับ base จากที่ทำได้จริง ไม่ใช่จากเป้า
// kind = up (ดีขึ้น) | try (หนักขึ้นแต่ยังเล่นไม่ครบ) | same | down
export function change(ex, base, cur) {
  const diff = Math.round((metricOf(ex, cur) - metricOf(ex, base)) * 100) / 100;
  const signed = (n, unit) => `${n > 0 ? '+' : '−'}${fmtNum(Math.abs(n))} ${unit}`;
  if (isCardio(ex) && distanceOf(base) && distanceOf(cur)) {
    const km = Math.round((distanceOf(cur) - distanceOf(base)) * 100) / 100;
    if (km > 0) return { kind: 'up', text: `▲ ${signed(km, 'กม.')}` };
    if (km < 0) return speedOf(cur) > speedOf(base) ? { kind: 'same', text: 'สั้นลง แต่เร็วขึ้น' } : { kind: 'down', text: `▼ ${signed(km, 'กม.')}` };
    // ระยะเท่ากัน: ใช้เวลาน้อยลง = ดีขึ้น
    if (diff) return diff < 0 ? { kind: 'up', text: `▲ เร็วขึ้น ${-diff} นาที` } : { kind: 'down', text: `▼ ช้าลง ${diff} นาที` };
    return { kind: 'same', text: 'เท่าเดิม' };
  }
  if (isWeighted(ex) && diff > 0) {
    return isComplete(cur) ? { kind: 'up', text: `▲ ${signed(diff, 'kg')}` } : { kind: 'try', text: 'หนักขึ้น แต่ยังไม่ครบ' };
  }
  if (isWeighted(ex) && diff < 0) {
    return isComplete(cur) && !isComplete(base) ? { kind: 'same', text: 'เบาลง แต่เล่นครบ' } : { kind: 'down', text: `▼ ${signed(diff, 'kg')}` };
  }
  // คาร์ดิโอเทียบนาที ; ที่เหลือ (รวมถึงน้ำหนักเท่าเดิม) เทียบจำนวนครั้งที่ทำได้จริง
  if (isCardio(ex) || (knowsReps(base) && knowsReps(cur))) {
    const n = isCardio(ex) ? diff : totalReps(cur) - totalReps(base);
    if (n) return { kind: n > 0 ? 'up' : 'down', text: `${n > 0 ? '▲' : '▼'} ${signed(n, unitOf(ex))}` };
  } else if (cur.sets_done !== base.sets_done) {
    return cur.sets_done > base.sets_done ? { kind: 'up', text: '▲ ครบมากขึ้น' } : { kind: 'down', text: '▼ ครบน้อยลง' };
  }
  return { kind: 'same', text: 'เท่าเดิม' };
}

// สรุปของคนหนึ่ง: เทียบครั้งแรกกับครั้งล่าสุดของทุกท่าที่เล่นอย่างน้อย 2 ครั้ง
export function personSummary(pid) {
  const tally = { up: 0, try: 0, same: 0, down: 0 };
  let total = 0;
  for (const ex of store.all('exercises')) {
    const h = progressOf(ex, pid);
    if (h.length < 2) continue;
    tally[change(ex, baselineOf(h), h[h.length - 1]).kind]++;
    total++;
  }
  return { tally, total };
}

// สถิติใหม่: ครั้งที่ทำได้มากกว่าทุกครั้งก่อนหน้า (ไม่นับครั้งแรก) ท่าที่ใช้น้ำหนักนับเฉพาะครั้งที่เล่นครบ
export function personalRecords() {
  const out = [];
  for (const p of store.all('profiles')) {
    for (const ex of store.all('exercises')) {
      let best = null;
      const h = progressOf(ex, p.id);
      const byKm = isCardio(ex) && h.some(distanceOf); // คาร์ดิโอที่มีระยะทาง ใช้ระยะทางไกลสุดเป็นสถิติ
      for (const e of h) {
        if (byKm && !distanceOf(e)) continue;
        if (isWeighted(ex) ? !isComplete(e) : !isCardio(ex) && !knowsReps(e)) continue;
        const v = byKm ? distanceOf(e) : metricOf(ex, e);
        if (best != null && v > best) out.push({ p, ex, date: e.date, text: byKm ? `${fmtNum(v)} กม.` : metricText(ex, v) });
        if (best == null || v > best) best = v;
      }
    }
  }
  return out.sort((a, b) => (a.date < b.date ? 1 : -1));
}

export function daysPlayedBetween(from, to) {
  return store.all('sessions').filter((s) => s.date >= from && s.date <= to && resultsOfSession(s.id).length).length;
}
