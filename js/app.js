import { store, pinStore } from './data/store.js';
import { buildSeed } from './data/seed.js';
import { setRenderer, rerender } from './core.js';
import { esc, toast, setSyncing } from './ui.js';
import { todayISO } from './domain.js';
import { addRest, stopRest, setRestSeconds, resumeRest } from './rest.js';
import * as scheduleView from './views/schedule.js';
import * as workoutView from './views/workout.js';
import * as overviewView from './views/overview.js';
import * as libraryView from './views/library.js';
import * as settingsView from './views/settings.js';
import * as pinView from './views/pin.js';

// [รูปแบบ hash, หน้าจอ, แท็บที่ไฮไลต์ (null = ซ่อนแถบล่าง), พารามิเตอร์]
const ROUTES = [
  [/^#\/schedule(?:\/day\/(\d))?$/, scheduleView, 'schedule', (m) => ({ day: m[1] != null ? +m[1] : null })],
  [/^#\/workout\/(\d{4}-\d{2}-\d{2})(?:\/plan\/(\d))?$/, workoutView, null, (m) => ({ date: m[1], plan: m[2] != null ? +m[2] : null })],
  [/^#\/overview(?:\/ex\/([\w-]+))?$/, overviewView, 'overview', (m) => ({ ex: m[1] || null })],
  [/^#\/library(?:\/day\/(\d))?$/, libraryView, 'library', (m) => ({ day: m[1] != null ? +m[1] : null })],
  [/^#\/settings$/, settingsView, 'settings', () => ({})],
];

const viewEl = document.getElementById('view');
const tabbar = document.getElementById('tabbar');
let current = null;
let ready = false;

function resolve() {
  const hash = location.hash || '#/schedule';
  for (const [re, view, tab, params] of ROUTES) {
    const m = hash.match(re);
    if (m) return { view, tab, params: params(m), hash };
  }
  return { view: scheduleView, tab: 'schedule', params: { day: null }, hash: '#/schedule' };
}

const fieldKey = (el) => JSON.stringify({ ...el.dataset });

function render() {
  if (!current) return;
  // จำตำแหน่งเลื่อนในแผ่นเด้งไว้ ไม่ให้เด้งกลับขึ้นบนทุกครั้งที่กดบันทึก
  const prevBody = viewEl.querySelector('.sheet-body');
  const prevKey = viewEl.querySelector('.sheet')?.getAttribute('aria-label');
  const scroll = prevBody ? prevBody.scrollTop : 0;
  const active = document.activeElement;
  const typing = active?.matches?.('#view input[data-change]') ? fieldKey(active) : null;
  viewEl.innerHTML = current.view.render(current.params);
  const nextBody = viewEl.querySelector('.sheet-body');
  // แตะช่องตัวเลขถัดไปแล้วหน้าวาดใหม่: ให้เคอร์เซอร์อยู่ช่องเดิมต่อ
  if (typing) [...viewEl.querySelectorAll('input[data-change]')].find((el) => fieldKey(el) === typing)?.focus({ preventScroll: true });
  if (nextBody && prevBody && viewEl.querySelector('.sheet')?.getAttribute('aria-label') === prevKey) nextBody.scrollTop = scroll;

  tabbar.hidden = !current.tab;
  document.body.classList.toggle('no-tabbar', !current.tab);
  tabbar.querySelectorAll('a').forEach((a) => {
    const on = a.dataset.tab === current.tab;
    a.classList.toggle('on', on);
    if (on) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
}

function route() {
  // ทางลัด: #/today เปิดหน้าบันทึกของวันนี้ทันที (กดค้างไอคอนแอพ > "เล่นวันนี้")
  if (location.hash === '#/today') return location.replace(`#/workout/${todayISO()}`);
  const next = resolve();
  const changed = !current || current.hash !== next.hash;
  current = next;
  if (changed) {
    current.view.enter?.(current.params);
    window.scrollTo(0, 0);
  }
  render();
}

// ---------- event delegation: data-act (คลิก), data-input (พิมพ์), data-change (เปลี่ยนค่า) ----------
function run(fn, ...args) {
  Promise.resolve()
    .then(() => fn(...args))
    .catch((err) => {
      console.error(err);
      toast(err?.message ? `ทำไม่สำเร็จ: ${err.message}` : 'ทำไม่สำเร็จ ลองอีกครั้ง');
    });
}

// พิมพ์ค้างแล้วแตะปุ่มอื่น: 'change' มาก่อน 'click' ถ้าบันทึกและวาดหน้าใหม่ทันที ปุ่มจะหายไปก่อนได้ click
// จึงพักไว้ก่อน แล้วบันทึกตอน click (หรือครบ 300 ms ถ้าไม่มี click ตามมา)
let heldChange = null;
let heldTimer;
function flushChange() {
  clearTimeout(heldTimer);
  const fn = heldChange;
  heldChange = null;
  fn?.();
  return !!fn;
}

document.addEventListener('click', (e) => {
  const flushed = flushChange();
  const el = e.target.closest('[data-act]');
  if (!el || !current || el.disabled) return;
  const fn = current.view.actions?.[el.dataset.act] || globalActions[el.dataset.act];
  if (!fn) return;
  e.preventDefault();
  // ให้ค่าที่เพิ่งพิมพ์ลงก่อน แล้วค่อยทำตามปุ่ม
  if (flushed) setTimeout(() => run(fn, el.dataset, el, e));
  else run(fn, el.dataset, el, e);
});

document.addEventListener('input', (e) => {
  const el = e.target.closest('[data-input]');
  const fn = el && current?.view.inputs?.[el.dataset.input];
  if (fn) run(fn, el.value, el.dataset, el);
});

document.addEventListener('change', (e) => {
  const el = e.target.closest('[data-change]');
  const fn = el && current?.view.changes?.[el.dataset.change];
  if (!fn) return;
  flushChange();
  const { value } = el;
  heldChange = () => run(fn, value, el.dataset, el);
  heldTimer = setTimeout(flushChange, 300);
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && document.querySelector('.sheet-layer')) current?.view.actions?.closeSheet?.({});
  if (current?.view === pinView) pinView.onKey(e);
});

// ---------- ดึงข้อมูลล่าสุด (เผื่อแฟนแก้จากอีกเครื่อง) ----------
const SYNC_MS = 15000;
// กำลังพิมพ์อยู่: ยังไม่วาดหน้าใหม่ ไม่ให้ตัวอักษรหรือเคอร์เซอร์หาย
const notTyping = () => !document.activeElement?.matches?.('input, textarea, select');

function autoSync() {
  if (!document.hidden && ready && store.isRemote) store.sync({ canApply: notTyping }).catch(() => {}); // เน็ตหลุดก็เงียบไว้ รอบหน้าลองใหม่
}
setInterval(autoSync, SYNC_MS);

// ปุ่มรีเฟรชเล็ก ๆ ที่หัวหน้าจอ (refreshBtn ใน ui.js) ใช้ได้ทุกหน้า
const globalActions = {
  // แถบเวลาพักระหว่างเซ็ท (rest.js)
  restAdd: (d) => addRest(d.pid, 30),
  restSkip: (d) => stopRest(d.pid),
  restSet(d) {
    setRestSeconds(+d.v);
    rerender();
  },
  async refresh() {
    setSyncing(true);
    try {
      const res = await store.sync({ fresh: true });
      toast(res === 'ok' ? 'อัปเดตล่าสุดแล้ว' : 'กำลังบันทึกอยู่ ลองอีกครั้ง');
    } finally {
      setSyncing(false);
    }
  },
};

// กลับมาเปิดแอพอีกครั้ง: ดึงทันที ไม่ต้องรอรอบ
document.addEventListener('visibilitychange', () => {
  autoSync();
});

// ---------- เริ่มแอพ ----------
store.setErrorHandler((e) => {
  console.error(e);
  toast(`บันทึกไม่สำเร็จ: ${e.message || 'ลองอีกครั้ง'}`);
});
setRenderer(render);
store.subscribe(render);
// ตรวจรหัส: ลองเปิดข้อมูลด้วยรหัสนี้ ถ้าเปิดได้แปลว่าถูก
pinView.setVerifier(async (pin) => {
  pinStore.set(pin);
  try {
    await store.init(buildSeed);
  } catch (e) {
    if (e.code === 'PIN_INVALID') return false;
    throw e;
  }
  setTimeout(start, 700);
  return true;
});

function showPin() {
  current = { view: pinView, tab: null, params: {}, hash: '#pin' };
  render();
}

function start() {
  if (!ready) window.addEventListener('hashchange', route);
  ready = true;
  current = null;
  route();
  resumeRest();
}

async function boot() {
  if (store.configured && !pinStore.get()) return showPin();
  try {
    await store.init(buildSeed);
  } catch (e) {
    if (e.code === 'PIN_INVALID' || e.code === 'PIN_REQUIRED') {
      pinStore.clear();
      return showPin();
    }
    console.error(e);
    tabbar.hidden = true;
    viewEl.innerHTML = `<div class="empty"><h2>เปิดข้อมูลไม่ได้</h2><p class="muted">${esc(e.message)}</p><button type="button" class="btn" onclick="location.reload()">ลองใหม่</button></div>`;
    return;
  }
  start();
}

boot();
