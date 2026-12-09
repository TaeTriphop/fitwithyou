// ตั้งค่าที่เก็บข้อมูล (เลือกตามลำดับ: API ของเราเอง > Supabase > เบราว์เซอร์เครื่องนี้)

// API ของเราเอง (backend/ บน VPS) ใส่แล้วจะใช้ตัวนี้แทน Supabase (ไม่ต้องมี / ท้าย)
//   ใช้จริงบน GitHub Pages (https):  'https://api.example.com' หรือ 'https://203-0-113-10.sslip.io'
//   ทดสอบด้วย IP ตรง (http):        'http://203.0.113.10:8787' (ใช้ได้เฉพาะตอนเปิดหน้าเว็บแบบ http เช่น localhost)
export const API_BASE_URL = '';

// Supabase (ดูวิธีหาค่าใน README.md หัวข้อ "ตั้งค่า Supabase")
// ถ้าเว้นว่างทั้ง API_BASE_URL และ Supabase แอพจะเก็บข้อมูลในเบราว์เซอร์ของเครื่องนี้แทน (ใช้ทดสอบได้)
export const SUPABASE_URL = 'https://tfwjhvtlvqyvmavkkoxx.supabase.co';
export const SUPABASE_ANON_KEY = 'sb_publishable_4xv_gj-MfWpiLvHg4DTMrQ_eb1GonDb';
