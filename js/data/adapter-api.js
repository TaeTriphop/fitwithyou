// เรียก API ของเราเอง (backend/ FastAPI + PostgreSQL บน VPS)
// มีเมธอดชุดเดียวกับ adapter อื่น: select, insert, update, remove, replaceAll
// และมีเพิ่ม: selectAll (โหลดทุกตารางในคำขอเดียว), uploadAvatar / removeAvatar (รูปโปรไฟล์)
const TIMEOUT_MS = 15000;
const UPLOAD_TIMEOUT_MS = 45000;
// เน็ตในยิมหลุดบ่อย: ลองส่งซ้ำอีก 2 ครั้งก่อนยอมแพ้ (ส่งซ้ำได้ปลอดภัย เพราะ id สร้างจากเครื่อง
// และฝั่ง API insert แบบ on conflict do nothing ส่วน update/delete ทำซ้ำก็ได้ผลเท่าเดิม)
const RETRY_DELAYS = [700, 2000];

function codeError(code, message) {
  const e = new Error(message);
  e.code = code;
  return e;
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

export function createApiAdapter({ url, pin }) {
  const base = url.replace(/\/+$/, '');

  async function send(method, path, body, timeout) {
    const headers = { 'x-app-pin': pin };
    const isForm = body instanceof FormData;
    if (body !== undefined && !isForm) headers['content-type'] = 'application/json';
    try {
      return await fetch(base + path, {
        method,
        headers,
        body: body === undefined ? undefined : isForm ? body : JSON.stringify(body),
        cache: 'no-store',
        signal: AbortSignal.timeout(timeout),
      });
    } catch (e) {
      throw codeError('NETWORK', e?.name === 'TimeoutError' ? 'เซิร์ฟเวอร์ตอบช้าเกินไป ลองอีกครั้ง' : 'เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ ลองเช็กอินเทอร์เน็ต');
    }
  }

  async function call(method, path, body, timeout = TIMEOUT_MS) {
    let res;
    for (let i = 0; ; i++) {
      try {
        res = await send(method, path, body, timeout);
        break;
      } catch (e) {
        if (i >= RETRY_DELAYS.length) throw e;
        await wait(RETRY_DELAYS[i]);
      }
    }
    if (res.status === 401) throw codeError('PIN_INVALID', 'รหัสไม่ถูกต้อง หรือถูกเปลี่ยนแล้ว');
    if (!res.ok) {
      let msg = '';
      try {
        const j = await res.json();
        if (typeof j.detail === 'string') msg = j.detail;
      } catch {}
      throw codeError(res.status === 429 ? 'PIN_LOCKED' : 'HTTP', msg || `เซิร์ฟเวอร์ตอบกลับ ${res.status}`);
    }
    return res.json();
  }

  // ส่งการเขียนทีละคำขอตามลำดับที่กด: กดรัว ๆ แล้วคำขอหลังจะไม่แซงคำขอแรก
  // (เช่น แก้ผลก่อนที่ผลจะถูกเพิ่ม หรือค่าเก่าทับค่าใหม่) หน้าจออัปเดตไปก่อนแล้ว จึงไม่ต้องรอ
  let last = Promise.resolve();
  const write = (...args) => {
    const p = last.then(() => call(...args));
    last = p.catch(() => {});
    return p;
  };

  const t = (table) => `/api/t/${encodeURIComponent(table)}`;
  const avatarPath = (id) => `/api/profiles/${encodeURIComponent(id)}/avatar`;

  return {
    name: 'api',
    selectAll: () => call('GET', '/api/all'),
    select: (table) => call('GET', t(table)),
    insert: (table, rows) => write('POST', t(table), rows),
    update: (table, id, patch) => write('PATCH', `${t(table)}/${encodeURIComponent(id)}`, patch),
    remove: (table, ids) => write('POST', `${t(table)}/delete`, { ids }),
    // ฝั่งเซิร์ฟเวอร์ทำใน transaction เดียว: ถ้าพังกลางทาง ข้อมูลเดิมไม่หาย
    replaceAll: (tables) => write('PUT', '/api/all', { tables }),

    // คืน { avatar_url: '/uploads/avatars/...' } (path บนเซิร์ฟเวอร์ ใช้ mediaUrl() ใน ui.js แปลงเป็นลิงก์เต็ม)
    uploadAvatar(id, blob) {
      const form = new FormData();
      form.append('file', blob, 'avatar.jpg');
      return call('POST', avatarPath(id), form, UPLOAD_TIMEOUT_MS);
    },
    removeAvatar: (id) => call('DELETE', avatarPath(id)),
  };
}
