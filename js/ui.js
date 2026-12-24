// ตัวช่วยสร้าง HTML ที่ใช้ซ้ำหลายหน้า
import { API_BASE_URL } from './config.js';

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

const ICONS = {
  refresh: '<path d="M20 11a8 8 0 1 0-2.3 6.3"/><path d="M20 5v6h-6"/>',
  back: '<path d="M15 18l-6-6 6-6"/>',
  next: '<path d="M9 6l6 6-6 6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  chart: '<path d="M4 19V9M10 19V5M16 19v-7M22 19H2"/>',
  sliders: '<path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>',
  play: '<path d="M7 4v16l13-8z"/>',
  timer: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2 2M9 2h6"/>',
  check: '<path d="M5 12l5 5L20 7"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  up: '<path d="M6 15l6-6 6 6"/>',
  down: '<path d="M6 9l6 6 6-6"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16v4z"/>',
  move: '<path d="M5 12h14M15 8l4 4-4 4"/>',
  moon: '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>',
  download: '<path d="M12 4v12M7 11l5 5 5-5M4 20h16"/>',
  upload: '<path d="M12 16V4M7 9l5-5 5 5M4 20h16"/>',
  del: '<path d="M21 5H9l-6 7 6 7h12z"/><path d="M13 9l5 6M18 9l-5 6"/>',
  camera: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
  warn: '<path d="M12 9v4M12 17h.01M10.3 3.9L2 18a2 2 0 0 0 1.7 3h16.6a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/>',
};

export function icon(name, size = 20) {
  return `<svg class="ic" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ''}</svg>`;
}

export function dot(p) {
  return `<span class="dot" style="--pc:${esc(p.color)}" aria-hidden="true"></span>`;
}

// รูปจากลิงก์: ถ้าโหลดไม่ขึ้น รูปจะหายไปเอง เหลือตัวอักษร/ข้อความเหมือนเดิม
function img(url, onerror) {
  return `<img src="${esc(url)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="${onerror}">`;
}

// ที่อยู่รูป: รูปที่อัปโหลดเก็บเป็น path บนเซิร์ฟเวอร์ (/uploads/...) ต้องต่อหน้าด้วยที่อยู่ API
// ลิงก์เต็ม (https://...) และ data URL ใช้ได้ตามเดิม
export function mediaUrl(url) {
  const u = url || '';
  if (u.startsWith('/uploads/') && API_BASE_URL) return API_BASE_URL.replace(/\/+$/, '') + u;
  return u;
}

export function avatar(p, cls = '') {
  const first = Array.from(p.name || '?')[0];
  return `<span class="avatar ${cls}" style="--pc:${esc(p.color)}" title="${esc(p.name)}">${esc(first)}${p.avatar_url ? img(mediaUrl(p.avatar_url), 'this.remove()') : ''}</span>`;
}

// สั่นเบา ๆ ตอนบันทึกสำเร็จ (Android; iOS ไม่สั่นแต่ไม่พัง)
export function buzz() {
  try {
    navigator.vibrate?.(12);
  } catch {}
}

export function thumb(ex, cls = '') {
  return ex?.image_url ? `<span class="thumb ${cls}">${img(ex.image_url, 'this.parentNode.remove()')}</span>` : '';
}

// ปุ่มดูตัวอย่างท่า: ค้นชื่อท่าใน TikTok (บนมือถือที่มีแอพจะเปิดแอพให้) และลิงก์คลิปที่เคยบันทึกไว้ ถ้ามี
export function clipLinks(ex) {
  const link = (href, label) => `<a class="btn-sm" href="${esc(href)}" target="_blank" rel="noopener">${icon('play', 14)}${label}</a>`;
  return `${link(`https://www.tiktok.com/search?q=${encodeURIComponent(ex.name)}`, 'ดูใน TikTok')}${ex.video_url ? link(ex.video_url, 'คลิปที่บันทึกไว้') : ''}`;
}

let toastTimer;
export function toast(msg) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2400);
}

// ปุ่มรีเฟรช: ดึงของที่อีกเครื่องเพิ่งแก้มาแสดงทันที (ใช้เฉพาะตอนต่อ API)
let syncing = false;
export function refreshBtn() {
  return API_BASE_URL ? `<button type="button" class="icon-btn refresh ${syncing ? 'is-spin' : ''}" data-act="refresh" aria-label="ดึงข้อมูลล่าสุด">${icon('refresh', 18)}</button>` : '';
}
export function setSyncing(on) {
  syncing = on;
  document.querySelectorAll('.refresh').forEach((b) => b.classList.toggle('is-spin', on));
}

// แผ่นเด้งจากด้านล่าง ปิดได้ด้วยปุ่ม X, แตะพื้นหลัง หรือกด Esc (action "closeSheet")
export function sheet({ title, sub = '', body, footer = '' }) {
  return `<div class="sheet-layer">
    <button type="button" class="sheet-scrim" data-act="closeSheet" aria-label="ปิด" tabindex="-1"></button>
    <div class="sheet" role="dialog" aria-modal="true" aria-label="${esc(title)}">
      <div class="sheet-handle" aria-hidden="true"></div>
      <div class="sheet-head">
        <div class="stack-0">${sub ? `<span class="muted">${esc(sub)}</span>` : ''}<h2>${esc(title)}</h2></div>
        <button type="button" class="icon-btn" data-act="closeSheet" aria-label="ปิด">${icon('x')}</button>
      </div>
      <div class="sheet-body">${body}</div>
      ${footer ? `<div class="sheet-foot">${footer}</div>` : ''}
    </div>
  </div>`;
}

// ช่องพิมพ์ตัวเลข: แตะแล้วเลือกทั้งหมดให้ พิมพ์ทับได้เลย บันทึกตอนกดเสร็จหรือแตะที่อื่น
export function numInput({ value, change, label, decimal = false, cls = '' }) {
  return `<input type="text" class="${cls}" inputmode="${decimal ? 'decimal' : 'numeric'}" enterkeyhint="done" autocomplete="off" ${change}
    value="${esc(value)}" aria-label="${esc(label)}" onfocus="this.select()" onkeydown="if(event.key==='Enter')this.blur()">`;
}
// อ่านตัวเลขที่พิมพ์ คืน null ถ้าใช้ไม่ได้
export function readNum(value, { min = 0, max = 1000, decimal = false } = {}) {
  const s = String(value).trim().replace(',', '.');
  if (!/^\d+(\.\d*)?$|^\.\d+$/.test(s)) return null;
  const n = decimal ? Math.round(+s * 100) / 100 : Math.round(+s);
  return n < min || n > max ? null : n;
}
// ปุ่มลัด 15 / 30 / 45 / 60 นาที
export function minuteChips(options, value, act, attrs) {
  return `<div class="min-chips">${options.map((m) => `<button type="button" class="chip-sug ${m === value ? 'ok' : ''}" data-act="${act}" ${attrs} data-v="${m}" aria-pressed="${m === value}">${m} นาที</button>`).join('')}</div>`;
}

// ปุ่ม − ค่า + ; dec/inc คือ attribute ของปุ่ม (เช่น data-act="..." data-d="-1")
// change = attribute ของช่องพิมพ์ (เช่น data-change="...") ถ้าใส่มา แตะตัวเลขแล้วพิมพ์เองได้
export function stepper({ value, dec, inc, label, cls = '', change = '', decimal = false }) {
  return `<div class="stepper ${cls}">
    <button type="button" ${dec} aria-label="ลด${esc(label)}">−</button>
    ${change ? numInput({ value, change, label, decimal, cls: 'stepper-val' }) : `<span class="stepper-val">${esc(value)}</span>`}
    <button type="button" ${inc} aria-label="เพิ่ม${esc(label)}">+</button>
  </div>`;
}
