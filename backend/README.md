# FitWithYou API (FastAPI + PostgreSQL)

หน้าเว็บ (GitHub Pages) เรียก API นี้ แล้ว API อ่าน/เขียน PostgreSQL บน VPS และเก็บรูปโปรไฟล์เป็นไฟล์

```
มือถือ ──https──▶ Caddy (หรือ nginx) ──▶ api (uvicorn, 127.0.0.1:8787) ──▶ PostgreSQL (host.docker.internal:5432)
                                              │ ตรวจ x-app-pin กับ APP_PIN
                                              └─ ./uploads/avatars/  (รูปโปรไฟล์ ผูก volume ไว้ อัปเดต container แล้วไม่หาย)
```

## Endpoint

ทุกคำขอใต้ `/api` ต้องมี header `x-app-pin` ตรงกับ `APP_PIN` (ตรวจก่อนอ่าน body) ผิดได้ 401 ผิดเกิน `MAX_PIN_FAILS` ครั้งได้ 429

| Method | Path | ใช้ทำอะไร |
|---|---|---|
| GET | `/health` | เช็กว่า API กับฐานข้อมูลยังทำงาน (ไม่ต้องใช้รหัส) |
| GET | `/api/all` | โหลดทุกตารางในคำขอเดียว `{ profiles: [...], ... }` |
| PUT | `/api/all` | แทนข้อมูลทั้งหมด `{ tables: {...} }` (นำเข้าไฟล์สำรอง / ล้างข้อมูล) ทำใน transaction เดียว |
| GET | `/api/t/{table}` | อ่านทั้งตาราง |
| POST | `/api/t/{table}` | เพิ่มแถว (array ของ object, ต้องมี `id`) id ซ้ำจะข้ามไป เพื่อให้ส่งซ้ำตอนเน็ตหลุดได้ |
| PATCH | `/api/t/{table}/{id}` | แก้บางคอลัมน์ |
| POST | `/api/t/{table}/delete` | ลบ `{ ids: [...] }` |
| POST | `/api/profiles/{id}/avatar` | อัปโหลดรูปโปรไฟล์ (multipart, ช่อง `file`, JPG/PNG/WebP ไม่เกิน `AVATAR_MAX_BYTES`) คืน `{ avatar_url }` |
| DELETE | `/api/profiles/{id}/avatar` | เอารูปออก (ลบไฟล์ด้วย) |
| GET | `/uploads/avatars/...` | ไฟล์รูป (ไม่ต้องใช้รหัส ชื่อไฟล์สุ่มเดาไม่ได้ แคชได้ 1 ปี) |

`profiles.avatar_url` เก็บเป็น path เช่น `/uploads/avatars/p-me-xxxx.jpg` หน้าเว็บต่อหน้าด้วย `API_BASE_URL` เอง จึงย้ายโดเมนได้โดยไม่ต้องแก้ข้อมูล
ลิงก์รูปเดิม (เช่น Pinterest) ยังแสดงได้ตามเดิม

## Deploy ขึ้น VPS

### 1. ฐานข้อมูล (ทำครั้งแรกครั้งเดียว)
```bash
sudo -u postgres psql -c "create database fitwithyou owner fitwithyou;"     # ถ้ายังไม่ได้สร้าง
psql "postgresql://fitwithyou:<รหัสผ่าน>@localhost:5432/fitwithyou" -f init.sql   # รันซ้ำได้ ไม่ลบข้อมูล
```
ให้ Docker ต่อ Postgres บนเครื่องได้: `postgresql.conf` ตั้ง `listen_addresses = '*'` และ `pg_hba.conf` เพิ่ม
`host fitwithyou fitwithyou 172.16.0.0/12 scram-sha-256` แล้ว `sudo systemctl reload postgresql`
(**ห้าม**เปิดพอร์ต 5432 ใน firewall สู่อินเทอร์เน็ต) ลองต่อจาก container:
```bash
docker run --rm --add-host=host.docker.internal:host-gateway postgres:16-alpine \
  psql "postgresql://fitwithyou:<รหัสผ่าน>@host.docker.internal:5432/fitwithyou" -c "select count(*) from profiles"
```

### 2. โค้ด + ค่าตั้ง
```bash
git clone <repo> fitwithyou && cd fitwithyou/backend     # หรือ git pull ถ้ามีอยู่แล้ว
cp .env.example .env && nano .env                          # DATABASE_URL, APP_PIN, ALLOWED_ORIGINS, ...
mkdir -p uploads/avatars && sudo chown -R 10001:10001 uploads   # container รันเป็น uid 10001 ต้องเขียนโฟลเดอร์นี้ได้
```
รหัสผ่านใน `DATABASE_URL` ที่มีอักขระพิเศษต้องเข้ารหัส เช่น `@` → `%40`, `#` → `%23`

### 3. รัน: เลือกแบบใดแบบหนึ่ง

**ก. HTTPS ด้วยโดเมน (ใช้จริงกับ GitHub Pages)**: เบราว์เซอร์ไม่ยอมให้หน้า https เรียก API ที่เป็น http จึงต้องแบบนี้
```bash
# .env: API_DOMAIN=api.example.com  (ชี้ DNS A record มาที่ IP ของ VPS ก่อน และเปิดพอร์ต 80/443)
#       ไม่มีโดเมน: ใช้ API_DOMAIN=<IP ขีดกลาง>.sslip.io เช่น 203-0-113-10.sslip.io ได้เลย ไม่ต้องตั้ง DNS
docker compose --profile caddy up -d --build
curl https://api.example.com/health        # {"ok":true}
```

**ข. เรียกตรงด้วย IP:พอร์ต (http)**: ใช้ทดสอบ หรือหน้าเว็บที่เปิดแบบ http (เช่น `python3 -m http.server` บนเครื่องตัวเอง)
```bash
# .env: API_BIND=0.0.0.0   (และเปิด firewall พอร์ต API_PORT เช่น sudo ufw allow 8787/tcp)
docker compose up -d --build
curl http://<IP ของ VPS>:8787/health
```

**ค. มี nginx อยู่แล้ว**: ปล่อย `API_BIND=127.0.0.1` รัน `docker compose up -d --build` แล้วให้ nginx ส่งต่อ
```nginx
location / {
  proxy_pass http://127.0.0.1:8787;
  proxy_set_header Host $host;
  proxy_set_header X-Forwarded-For $remote_addr;   # ใช้ $remote_addr ไม่อย่างนั้นปลอมไอพีหลบตัวกันเดารหัสได้
  proxy_set_header X-Forwarded-Proto $scheme;
  client_max_body_size 25m;                         # ให้นำเข้าไฟล์สำรองใหญ่ ๆ ได้
}
```

### 4. ชี้หน้าเว็บมาที่ API
แก้ `js/config.js`:
```js
export const API_BASE_URL = 'https://api.example.com';   // ไม่มี / ท้าย
```
แล้ว push ขึ้น GitHub Pages และต้องมี origin ของหน้าเว็บใน `ALLOWED_ORIGINS` เช่น `https://<ชื่อ>.github.io`
(ไม่มี `/` ท้าย และไม่มีชื่อ repo ต่อท้าย)

### 5. ย้ายข้อมูลเดิมจาก Supabase (ต้องสำรองข้อมูลก่อน push ข้อ 4)
1. โค้ดปัจจุบันไม่มีตัวต่อ Supabase แล้ว ให้เปิดแอพเวอร์ชันเก่าที่ยังต่ออยู่ แล้วไปที่ **ตั้งค่า > สำรองข้อมูลเป็นไฟล์**
2. ใส่ `API_BASE_URL` เปิดแอพใหม่ ใส่รหัส แล้วไปที่ **ตั้งค่า > นำเข้าจากไฟล์สำรอง** แล้วเลือกไฟล์เดิม
3. รูปโปรไฟล์ที่เป็นลิงก์ Pinterest จะติดมาด้วย ถ้าอยากเก็บรูปไว้ที่ VPS ให้แตะรูปในหน้าตั้งค่าแล้วเลือกรูปใหม่

### อัปเดตเวอร์ชัน
```bash
git pull && docker compose --profile caddy up -d --build   # รูปใน ./uploads และข้อมูลใน Postgres อยู่ครบ
docker compose logs -f api                                 # ดู log
```

### อัปเดตโครงสร้างฐานข้อมูล
คอลัมน์ `results.set_reps` (จำนวนครั้งจริงรายเซ็ท) และ `results.distance` (ระยะทางคาร์ดิโอ กม.) ต้องเพิ่มก่อน push หน้าเว็บ แล้วรีสตาร์ท API เพราะ API อ่านรายชื่อคอลัมน์ตอนเริ่ม
ถ้ายังไม่เพิ่ม แอพใช้ได้ปกติ แต่ค่าของคอลัมน์ที่ขาดจะไม่ถูกเก็บ รันในโฟลเดอร์ `backend/` (รันซ้ำได้ ไม่กระทบข้อมูลเดิม):
```bash
docker compose exec -T api python -c "import os,psycopg; c=psycopg.connect(os.environ['DATABASE_URL']); c.execute('alter table results add column if not exists set_reps jsonb, add column if not exists distance numeric'); c.commit(); print('ok')"
docker compose restart api
```

### สำรองข้อมูล (ใส่ cron วันละครั้ง)
```bash
pg_dump "postgresql://fitwithyou:...@localhost:5432/fitwithyou" -Fc -f fitwithyou-$(date +%F).dump
tar czf uploads-$(date +%F).tgz uploads/
```

## ทดสอบในเครื่อง

```bash
cp .env.example .env   # ตั้ง DATABASE_URL=postgresql://fitwithyou:fitwithyou@db:5432/fitwithyou
docker compose --profile localdb up -d --build   # ได้ Postgres พร้อมตารางจาก init.sql
curl -H "x-app-pin: <APP_PIN>" http://127.0.0.1:8787/api/all
docker compose --profile localdb down -v         # ลบทิ้งทั้งหมด
```

## ค่าใน .env

| ค่า | ค่าเริ่มต้น | ความหมาย |
|---|---|---|
| `DATABASE_URL` | (ต้องใส่) | ที่อยู่ Postgres |
| `APP_PIN` | (ต้องใส่) | รหัสวันครบรอบ ต้องตรงกับที่ใส่ในแอพ |
| `ALLOWED_ORIGINS` | (ว่าง = ไม่มีเว็บไหนเรียกได้) | origin ของหน้าเว็บ คั่นด้วย `,` |
| `MAX_PIN_FAILS` / `PIN_WINDOW_SECONDS` | 10 / 900 | ผิดกี่ครั้งในกี่วินาทีถึงถูกพัก |
| `API_BIND` / `API_PORT` | 127.0.0.1 / 8787 | ที่อยู่/พอร์ตที่ API ฟังบนเครื่อง VPS |
| `API_DOMAIN` | | โดเมนสำหรับ Caddy (`--profile caddy`) |
| `AVATAR_MAX_BYTES` | 2097152 | ขนาดรูปโปรไฟล์สูงสุด |
| `MAX_BODY_BYTES` | 26214400 | ขนาดคำขอสูงสุด (ไฟล์สำรองที่นำเข้า) |
