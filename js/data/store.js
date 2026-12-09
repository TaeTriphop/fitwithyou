// ชั้นข้อมูลกลาง: หน้าจอทุกหน้าอ่าน/เขียนข้อมูลผ่านไฟล์นี้เท่านั้น
// เลือกที่เก็บข้อมูลตาม js/config.js: API ของเราเอง (API_BASE_URL) > Supabase > localStorage
import { API_BASE_URL, SUPABASE_URL, SUPABASE_ANON_KEY } from '../config.js';
import { createLocalAdapter } from './adapter-local.js';

// ลำดับนี้สำคัญ: ตารางที่ถูกอ้างอิงต้องมาก่อน
export const TABLES = ['profiles', 'exercises', 'plan_items', 'targets', 'sessions', 'results', 'exercise_notes'];

let adapter = null;
const cache = Object.fromEntries(TABLES.map((t) => [t, []]));
const listeners = new Set();
let onError = (e) => console.error(e);

// รหัสลับจำไว้ในเครื่อง (ใส่ครั้งเดียว)
const PIN_KEY = 'fitwithyou:pin';
export const pinStore = {
  get: () => localStorage.getItem(PIN_KEY) || '',
  set: (pin) => localStorage.setItem(PIN_KEY, pin),
  clear: () => localStorage.removeItem(PIN_KEY),
};

export function uid() {
  if (globalThis.crypto?.randomUUID) return crypto.randomUUID();
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
}

function codeError(code, message) {
  const e = new Error(message);
  e.code = code;
  return e;
}

async function getAdapter() {
  if (adapter) return adapter;
  if (API_BASE_URL || (SUPABASE_URL && SUPABASE_ANON_KEY)) {
    const pin = pinStore.get();
    if (!pin) throw codeError('PIN_REQUIRED', 'ต้องใส่รหัสก่อน');
    if (API_BASE_URL) {
      const { createApiAdapter } = await import('./adapter-api.js');
      adapter = createApiAdapter({ url: API_BASE_URL, pin });
      return adapter;
    }
    const { createSupabaseAdapter } = await import('./adapter-supabase.js');
    adapter = createSupabaseAdapter({ url: SUPABASE_URL, anonKey: SUPABASE_ANON_KEY, pin });
  } else {
    adapter = createLocalAdapter();
  }
  return adapter;
}

function blobToDataURL(blob) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = () => reject(new Error('อ่านรูปไม่ได้'));
    r.readAsDataURL(blob);
  });
}

function emit() {
  listeners.forEach((fn) => fn());
}

async function loadAll() {
  const next = {};
  // adapter ที่โหลดทุกตารางได้ในคำขอเดียว (API) ใช้ทางนั้น ไม่อย่างนั้นโหลดทีละตาราง
  const all = adapter.selectAll ? await adapter.selectAll() : null;
  for (const t of TABLES) next[t] = (all ? all[t] : await adapter.select(t)) || [];
  Object.assign(cache, next);
}

// ถ้าบันทึกไม่สำเร็จ ให้แจ้ง แล้วโหลดข้อมูลจริงกลับมา เพื่อไม่ให้หน้าจอกับข้อมูลไม่ตรงกัน
async function guard(promise) {
  try {
    await promise;
  } catch (e) {
    onError(e);
    try {
      await loadAll();
      emit();
    } catch {}
  }
}

export const store = {
  get isRemote() {
    return !!adapter && adapter.name !== 'local';
  },
  get backend() {
    return adapter?.name || null;
  },
  get configured() {
    return !!(API_BASE_URL || (SUPABASE_URL && SUPABASE_ANON_KEY));
  },

  lock() {
    pinStore.clear();
    adapter = null;
  },

  // เปิดข้อมูล: รหัสผิด Supabase จะไม่ส่งข้อมูลคนกลับมาเลย (ตารางคนมี 2 แถวเสมอ) ส่วน API ตอบ 401 (PIN_INVALID)
  async init(buildSeed) {
    adapter = null;
    await getAdapter();
    await loadAll();
    if (!cache.profiles.length) {
      if (adapter.name !== 'local') throw codeError('PIN_INVALID', 'รหัสไม่ถูกต้อง');
      await adapter.insert('profiles', buildSeed().profiles);
      await loadAll();
    }
  },

  async reload() {
    await loadAll();
    emit();
  },

  all(table) {
    return cache[table];
  },

  subscribe(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },

  setErrorHandler(fn) {
    onError = fn;
  },

  // ทุกการเขียนอัปเดตหน้าจอทันที แล้วค่อยบันทึกจริง
  // opts.silent = ไม่วาดหน้าจอใหม่ (ใช้กับช่องพิมพ์ ไม่ให้เคอร์เซอร์หลุด)
  async insert(table, row, opts = {}) {
    const r = { id: uid(), created_at: new Date().toISOString(), ...row };
    cache[table] = [...cache[table], r];
    if (!opts.silent) emit();
    await guard(adapter.insert(table, [r]));
    return r;
  },

  async update(table, id, patch, opts = {}) {
    cache[table] = cache[table].map((r) => (r.id === id ? { ...r, ...patch } : r));
    if (!opts.silent) emit();
    await guard(adapter.update(table, id, patch));
  },

  async remove(table, id) {
    cache[table] = cache[table].filter((r) => r.id !== id);
    emit();
    await guard(adapter.remove(table, [id]));
  },

  async removeWhere(table, predicate) {
    const ids = cache[table].filter(predicate).map((r) => r.id);
    if (!ids.length) return;
    const set = new Set(ids);
    cache[table] = cache[table].filter((r) => !set.has(r.id));
    emit();
    await guard(adapter.remove(table, ids));
  },

  // รูปโปรไฟล์: API เก็บเป็นไฟล์บนเซิร์ฟเวอร์ ส่วน Supabase/เครื่องนี้ เก็บรูปที่ย่อแล้วเป็น data URL ในช่อง avatar_url
  // ไม่ได้อัปเดตหน้าจอก่อนเหมือนการเขียนอื่น เพราะต้องรอที่อยู่รูปจากเซิร์ฟเวอร์ (error จะโยนให้หน้าจอแจ้งเอง)
  async setAvatar(id, blob) {
    let url;
    if (adapter.uploadAvatar) url = (await adapter.uploadAvatar(id, blob)).avatar_url;
    else {
      url = await blobToDataURL(blob);
      await adapter.update('profiles', id, { avatar_url: url });
    }
    cache.profiles = cache.profiles.map((p) => (p.id === id ? { ...p, avatar_url: url } : p));
    emit();
  },

  async clearAvatar(id) {
    if (adapter.removeAvatar) await adapter.removeAvatar(id);
    else await adapter.update('profiles', id, { avatar_url: '' });
    cache.profiles = cache.profiles.map((p) => (p.id === id ? { ...p, avatar_url: '' } : p));
    emit();
  },

  exportAll() {
    return { app: 'fitwithyou', version: 2, exported_at: new Date().toISOString(), tables: structuredClone(cache) };
  },

  async importAll(data) {
    if (!data || data.app !== 'fitwithyou' || data.version !== 2 || typeof data.tables !== 'object') {
      throw new Error('ไฟล์นี้ไม่ใช่ไฟล์สำรองของ FitWithYou เวอร์ชันนี้');
    }
    const tables = Object.fromEntries(TABLES.map((t) => [t, Array.isArray(data.tables[t]) ? data.tables[t] : []]));
    await adapter.replaceAll(tables);
    await loadAll();
    emit();
  },

  // ล้างทุกอย่าง แต่เก็บชื่อและรูปของคุณสองคนไว้
  async reset(buildSeed) {
    const seed = buildSeed();
    if (cache.profiles.length) seed.profiles = structuredClone(cache.profiles);
    await adapter.replaceAll(seed);
    await loadAll();
    emit();
  },
};
