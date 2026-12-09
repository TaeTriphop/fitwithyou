// แท็บ "ตั้งค่า": ชื่อ, รูปโปรไฟล์, การเชื่อมต่อ, สำรอง/ล้างข้อมูล
import { store } from '../data/store.js';
import { buildSeed } from '../data/seed.js';
import { rerender } from '../core.js';
import { esc, icon, avatar, toast } from '../ui.js';
import { squareJpeg } from '../image.js';
import * as D from '../domain.js';

// uploading = id ของคนที่กำลังอัปโหลดรูป
const st = { uploading: null };

export function enter() {
  st.uploading = null;
}

function profileBlock(p) {
  const busy = st.uploading === p.id;
  const inputId = `avatar-${esc(p.id)}`;
  return `<div class="profile-block">
    <label class="avatar-edit ${busy ? 'busy' : ''}" for="${inputId}" aria-label="เปลี่ยนรูปของ${esc(p.name)}">
      ${avatar(p, 'xl')}
      <span class="avatar-cam" aria-hidden="true">${icon('camera', 16)}</span>
    </label>
    <input id="${inputId}" type="file" accept="image/*" class="sr-only" data-change="avatarFile" data-id="${esc(p.id)}" ${busy ? 'disabled' : ''}>
    <div class="stack-8 grow">
      <label class="field"><span class="label">ชื่อ</span>
        <input class="input" data-change="name" data-id="${esc(p.id)}" value="${esc(p.name)}" maxlength="20" enterkeyhint="done"></label>
      <div class="row wrap">
        ${busy
          ? '<span class="muted" role="status">กำลังอัปโหลดรูป…</span>'
          : `<label class="btn-sm file-btn" for="${inputId}">${icon('camera', 16)}${p.avatar_url ? 'เปลี่ยนรูป' : 'ใส่รูป'}</label>
             ${p.avatar_url ? `<button type="button" class="btn-sm" data-act="removeAvatar" data-id="${esc(p.id)}">เอารูปออก</button>` : ''}`}
      </div>
    </div>
  </div>`;
}

export function render() {
  const people = D.profiles();
  const days = store.all('sessions').filter((s) => D.resultsOfSession(s.id).length).length;
  const where = store.isRemote
    ? `เชื่อมกับ${store.backend === 'api' ? 'เซิร์ฟเวอร์ของเรา' : ' Supabase'}แล้ว คุณกับแฟนเห็นข้อมูลชุดเดียวกันทุกเครื่องที่ใส่รหัสแล้ว`
    : 'ยังไม่ได้เชื่อมเซิร์ฟเวอร์ ข้อมูลเก็บอยู่ในเบราว์เซอร์ของเครื่องนี้เท่านั้น (ตั้งค่าได้ใน js/config.js)';

  return `
    <header class="page-head"><h1>ตั้งค่า</h1></header>

    <section class="card">
      <h3 class="label">คุณกับแฟน</h3>
      ${people.map(profileBlock).join('')}
      <p class="muted">แตะรูปเพื่อเลือกจากอัลบั้มหรือถ่ายใหม่ แอพจะย่อรูปให้เล็กก่อนส่ง ถ้าไม่ใส่รูปจะแสดงตัวอักษรแรกของชื่อแทน</p>
    </section>

    <section class="card">
      <h3 class="label">ข้อมูล</h3>
      <p>${where}</p>
      <p class="muted">ตอนนี้มี ${store.all('exercises').length} ท่าในคลัง และบันทึกการเล่นไว้ ${days} วัน</p>
      <button type="button" class="btn-ghost" data-act="export">${icon('download', 18)}สำรองข้อมูลเป็นไฟล์</button>
      <label class="btn-ghost file-btn">${icon('upload', 18)}นำเข้าจากไฟล์สำรอง
        <input type="file" accept="application/json,.json" data-change="import" class="sr-only">
      </label>
      ${store.isRemote ? `<button type="button" class="btn-ghost" data-act="lock">ล็อกแอพในเครื่องนี้ (ต้องใส่รหัสใหม่)</button>` : ''}
    </section>

    <section class="card">
      <h3 class="label">เริ่มใหม่</h3>
      <p class="muted">ลบท่า แผน และประวัติการเล่นทั้งหมด${store.isRemote ? ' (ของทั้งคุณและแฟน)' : ''} เหลือแค่ชื่อของคุณสองคน</p>
      <button type="button" class="btn-danger" data-act="reset">${icon('trash', 18)}ล้างข้อมูลทั้งหมด</button>
    </section>
  `;
}

export const changes = {
  async name(value, d) {
    const name = value.trim();
    if (!name) return toast('ชื่อห้ามว่าง');
    await store.update('profiles', d.id, { name });
    toast('บันทึกชื่อแล้ว');
  },
  async avatarFile(_, d, el) {
    const file = el.files?.[0];
    el.value = '';
    if (!file || st.uploading) return;
    st.uploading = d.id;
    rerender();
    try {
      const blob = await squareJpeg(file);
      await store.setAvatar(d.id, blob);
      toast('เปลี่ยนรูปแล้ว');
    } finally {
      st.uploading = null;
      rerender();
    }
  },
  async import(_, d, el) {
    const file = el.files?.[0];
    el.value = '';
    if (!file) return;
    let data;
    try {
      data = JSON.parse(await file.text());
    } catch {
      throw new Error('อ่านไฟล์ไม่ได้ ต้องเป็นไฟล์ .json ที่สำรองจากแอพนี้');
    }
    if (!confirm('แทนที่ข้อมูลทั้งหมดด้วยข้อมูลจากไฟล์?')) return;
    await store.importAll(data);
    toast('นำเข้าข้อมูลแล้ว');
  },
};

export const actions = {
  async removeAvatar(d) {
    if (!confirm('เอารูปโปรไฟล์ออก?')) return;
    await store.clearAvatar(d.id);
    toast('เอารูปออกแล้ว');
  },
  export() {
    const blob = new Blob([JSON.stringify(store.exportAll(), null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `fitwithyou-backup-${D.todayISO()}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    toast('สร้างไฟล์สำรองแล้ว');
  },
  async reset() {
    if (!confirm('ล้างท่า แผน และประวัติทั้งหมด? ข้อมูลที่ลบแล้วกู้คืนไม่ได้')) return;
    await store.reset(buildSeed);
    toast('ล้างข้อมูลแล้ว');
  },
  lock() {
    if (!confirm('ล็อกแอพในเครื่องนี้? ข้อมูลยังอยู่ครบ ใส่วันครบรอบอีกครั้งก็เข้าได้')) return;
    store.lock();
    location.reload();
  },
};
