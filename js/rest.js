// จับเวลาพักระหว่างเซ็ท: นับแยกคน (สลับกันเล่นได้) เก็บเฉพาะในเครื่องนี้ ไม่ส่งขึ้นเซิร์ฟเวอร์
// แถบเวลาอยู่ใน #rest นอก #view จึงไม่หายตอนหน้าวาดใหม่ ; เก็บเป็น "เวลาที่ครบ" จึงไม่เพี้ยนแม้จอดับไป
import { esc, icon, dot } from './ui.js';
import * as D from './domain.js';

export const REST_OPTIONS = [0, 60, 90, 120]; // วินาที ; 0 = ปิด
const SEC_KEY = 'fitwithyou:rest-sec';
const RUN_KEY = 'fitwithyou:rest';
const KEEP_MS = 30000; // พักครบแล้วค้างข้อความไว้เท่านี้ แล้วหายเอง

const read = (key) => {
  try {
    return JSON.parse(localStorage.getItem(key));
  } catch {
    return null;
  }
};
const write = (key, value) => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {}
};

let timers = read(RUN_KEY) || {}; // id คน → { end, rang }
let interval = null;

export function restSeconds() {
  const n = read(SEC_KEY);
  return REST_OPTIONS.includes(n) ? n : 90;
}

// เปลี่ยนเวลาพัก: ตัวที่กำลังนับอยู่ปรับตามด้วย
export function setRestSeconds(sec) {
  const diff = (sec - restSeconds()) * 1000;
  write(SEC_KEY, sec);
  if (!sec) return clearRest();
  for (const t of Object.values(timers)) if (!t.rang) t.end += diff;
  update();
}

export function startRest(pid) {
  const sec = restSeconds();
  if (!sec) return;
  timers[pid] = { end: Date.now() + sec * 1000, rang: false };
  update();
}

export function addRest(pid, sec) {
  const t = timers[pid];
  if (!t) return;
  timers[pid] = { end: Math.max(t.end, Date.now()) + sec * 1000, rang: false };
  update();
}

export function stopRest(pid) {
  if (!timers[pid]) return;
  delete timers[pid];
  update();
}

export function clearRest() {
  timers = {};
  update();
}

// ---------- เสียงและสั่น ----------
let audio = null;
// เบราว์เซอร์ยอมให้มีเสียงเมื่อเริ่มจากการแตะ จึงเรียกตอนแตะเซ็ท
export function unlockSound() {
  if (!restSeconds()) return;
  try {
    // ambient = เล่นปนกับเพลงที่เปิดอยู่ ไม่ไปหยุดเพลง (iOS)
    if (navigator.audioSession) navigator.audioSession.type = 'ambient';
    audio ??= new AudioContext();
    if (audio.state !== 'running') audio.resume().catch(() => {});
  } catch {}
}

function ring() {
  try {
    navigator.vibrate?.([200, 100, 200]);
  } catch {}
  if (audio?.state !== 'running') return;
  for (const at of [0, 0.25, 0.5]) {
    const t = audio.currentTime + at;
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.frequency.value = 880;
    gain.gain.setValueAtTime(0.3, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
    osc.connect(gain).connect(audio.destination);
    osc.start(t);
    osc.stop(t + 0.2);
  }
}

// ---------- กันจอดับระหว่างนับ (จอดับแล้วเบราว์เซอร์หยุดทำงาน จะไม่มีเสียงเตือน) ----------
let lock = null;
let locking = false;
const counting = () => Object.values(timers).some((t) => !t.rang);
async function syncLock() {
  if (locking) return;
  if (!counting()) {
    lock?.release().catch(() => {});
    lock = null;
    return;
  }
  if ((lock && !lock.released) || document.hidden || !navigator.wakeLock) return;
  locking = true;
  try {
    lock = await navigator.wakeLock.request('screen');
  } catch {
    lock = null; // เช่น โหมดประหยัดแบต
  } finally {
    locking = false;
  }
  if (!counting()) syncLock(); // ข้ามไปแล้วระหว่างรอ
}

// ---------- แถบเวลา ----------
const clock = (ms) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

function draw() {
  const el = document.getElementById('rest');
  const people = D.profiles().filter((p) => timers[p.id]);
  el.hidden = !people.length;
  document.body.classList.toggle('resting', people.length > 0);
  document.body.style.setProperty('--rest-n', people.length);
  el.innerHTML = people
    .map((p) => {
      const t = timers[p.id];
      const a = `data-pid="${esc(p.id)}"`;
      return `<div class="rest-row ${t.rang ? 'is-done' : ''}">${dot(p)}<span class="ellipsis grow">${esc(p.name)} ${t.rang ? 'พักครบแล้ว' : 'พัก'}</span>
        ${t.rang ? '' : `<strong class="rest-time" role="timer" ${a}>${clock(t.end - Date.now())}</strong>`}
        <button type="button" data-act="restAdd" ${a} aria-label="พักเพิ่ม 30 วินาที ${esc(p.name)}">+30 วิ</button>
        <button type="button" data-act="restSkip" ${a} aria-label="ปิดเวลาพักของ${esc(p.name)}">${icon('x', 18)}</button></div>`;
    })
    .join('');
}

function update() {
  write(RUN_KEY, timers);
  draw();
  syncLock();
  const any = Object.keys(timers).length > 0;
  if (any && !interval) interval = setInterval(tick, 250);
  if (!any) {
    clearInterval(interval);
    interval = null;
  }
}

function tick() {
  const now = Date.now();
  let changed = false;
  for (const [pid, t] of Object.entries(timers)) {
    if (now >= t.end + KEEP_MS) {
      delete timers[pid];
      changed = true;
    } else if (now >= t.end && !t.rang) {
      t.rang = true;
      changed = true;
      if (now - t.end < 3000) ring(); // เพิ่งกลับมาเปิดแอพหลังครบนานแล้ว ไม่ต้องส่งเสียง
    }
  }
  if (changed) return update();
  document.querySelectorAll('#rest .rest-time').forEach((el) => {
    const text = clock(timers[el.dataset.pid].end - now);
    if (el.textContent !== text) el.textContent = text;
  });
}

// เรียกหลังโหลดข้อมูลเสร็จ: นับต่อจากเดิมถ้าแอพถูกปิดไประหว่างพัก
export function resumeRest() {
  tick();
  update();
}

document.addEventListener('visibilitychange', () => {
  if (!document.hidden && interval) {
    tick();
    syncLock(); // ระบบปลดล็อกจอเองทุกครั้งที่สลับแอพ
  }
});
