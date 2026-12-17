"""FitWithYou API: FastAPI + PostgreSQL ของเราเอง

รูปแบบ endpoint ตรงกับ adapter ฝั่งหน้าเว็บ (select / insert / update / remove / replaceAll)
ทุกคำขอใต้ /api ต้องส่ง header x-app-pin (ตรวจใน middleware guard_api) ให้ตรงกับ APP_PIN ใน .env
รูปโปรไฟล์เก็บเป็นไฟล์ใน UPLOAD_DIR และเสิร์ฟที่ /uploads/... (ไม่ต้องใช้รหัส เพราะแท็ก <img> ส่ง header ไม่ได้
ชื่อไฟล์จึงสุ่มให้เดาไม่ได้)
"""

import hmac
import logging
import os
import re
import secrets
import threading
import time
from collections import defaultdict, deque
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any

import psycopg
from fastapi import Body, FastAPI, File, HTTPException, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from psycopg import errors, sql
from psycopg.rows import dict_row
from psycopg.types.json import Jsonb
from psycopg_pool import ConnectionPool

log = logging.getLogger("fitwithyou")

# ---------- ตั้งค่าจาก .env ----------
DATABASE_URL = os.environ.get("DATABASE_URL", "")
APP_PIN = os.environ.get("APP_PIN", "")
# เบราว์เซอร์ส่ง Origin แบบไม่มี / ท้าย จึงตัดออกให้ เผื่อใส่ติดมาใน .env
ALLOWED_ORIGINS = [o.strip().rstrip("/") for o in os.environ.get("ALLOWED_ORIGINS", "").split(",") if o.strip()]
MAX_PIN_FAILS = int(os.environ.get("MAX_PIN_FAILS", "10"))  # ใส่รหัสผิดได้กี่ครั้ง
PIN_WINDOW = int(os.environ.get("PIN_WINDOW_SECONDS", "900"))  # ภายในกี่วินาที ก่อนถูกพักไว้
UPLOAD_DIR = Path(os.environ.get("UPLOAD_DIR", "/app/uploads"))
MAX_BODY_BYTES = int(os.environ.get("MAX_BODY_BYTES", str(25 * 1024 * 1024)))  # ไฟล์สำรองที่นำเข้าใหญ่สุดได้เท่านี้
AVATAR_MAX_BYTES = int(os.environ.get("AVATAR_MAX_BYTES", str(2 * 1024 * 1024)))  # หน้าเว็บย่อรูปให้เหลือราว 50 KB อยู่แล้ว

if not DATABASE_URL:
    raise RuntimeError("ต้องตั้ง DATABASE_URL ใน .env")
if len(APP_PIN) < 4:
    raise RuntimeError("ต้องตั้ง APP_PIN ใน .env (อย่างน้อย 4 ตัว)")

# โฟลเดอร์เก็บรูป: ผูกกับ ./uploads บนเครื่อง VPS (ดู docker-compose.yml) อัปเดต container แล้วรูปไม่หาย
AVATAR_DIR = UPLOAD_DIR / "avatars"
try:
    AVATAR_DIR.mkdir(parents=True, exist_ok=True)
except PermissionError:
    pass
if not os.access(AVATAR_DIR, os.W_OK):
    raise RuntimeError(
        f"เขียนไฟล์ใน {AVATAR_DIR} ไม่ได้: บน VPS ให้รัน "
        "`mkdir -p uploads/avatars && sudo chown -R 10001:10001 uploads` ในโฟลเดอร์ backend/"
    )

# ลำดับนี้สำคัญ: ตารางที่ถูกอ้างอิงต้องมาก่อน (ตรงกับ TABLES ใน js/data/store.js)
TABLES = ["profiles", "exercises", "plan_items", "targets", "sessions", "results", "exercise_notes"]

pool = ConnectionPool(DATABASE_URL, min_size=1, max_size=5, open=False, kwargs={"row_factory": dict_row})
COLUMNS: dict[str, dict[str, str]] = {}  # ตาราง -> {คอลัมน์: ชนิดข้อมูล} อ่านจากฐานข้อมูลตอนเริ่ม


def load_columns() -> None:
    with pool.connection() as conn:
        rows = conn.execute(
            "select table_name, column_name, data_type from information_schema.columns "
            "where table_schema = current_schema() and table_name = any(%s)",
            (TABLES,),
        ).fetchall()
    COLUMNS.clear()
    for r in rows:
        COLUMNS.setdefault(r["table_name"], {})[r["column_name"]] = r["data_type"]
    missing = [t for t in TABLES if t not in COLUMNS]
    if missing:
        raise RuntimeError(f"ยังไม่มีตาราง {missing} ในฐานข้อมูล ให้รัน backend/init.sql ก่อน")


@asynccontextmanager
async def lifespan(_: FastAPI):
    pool.open(wait=True, timeout=30)
    load_columns()
    yield
    pool.close()


app = FastAPI(title="FitWithYou API", lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)

# ---------- ตรวจรหัส + กันเดารหัส ----------
# รหัสเป็นวันที่ 8 หลัก เดาได้ไม่ยาก จึงพักไอพีที่ใส่ผิดเกิน MAX_PIN_FAILS ครั้งใน PIN_WINDOW วินาที
_fails: dict[str, deque] = defaultdict(deque)
_fails_lock = threading.Lock()


def pin_problem(request: Request) -> tuple[int, str] | None:
    """คืน (status, ข้อความ) ถ้าไม่ผ่าน หรือ None ถ้ารหัสถูก"""
    ip = request.client.host if request.client else "?"
    now = time.monotonic()
    with _fails_lock:
        q = _fails[ip]
        while q and now - q[0] > PIN_WINDOW:
            q.popleft()
        if len(q) >= MAX_PIN_FAILS:
            return 429, "ใส่รหัสผิดหลายครั้ง รอสักครู่แล้วลองใหม่"
    given = request.headers.get("x-app-pin", "")
    if hmac.compare_digest(given.encode(), APP_PIN.encode()):
        with _fails_lock:
            _fails.pop(ip, None)
        return None
    with _fails_lock:
        _fails[ip].append(now)
    return 401, "รหัสไม่ถูกต้อง"


# ด่านแรกของทุกคำขอ /api: ตรวจขนาดและรหัส *ก่อน* อ่าน body
# (ถ้าใช้ Depends ของ FastAPI จะอ่าน/แยกไฟล์ที่อัปโหลดเสร็จก่อนค่อยตรวจรหัส คนไม่มีรหัสก็ยิงไฟล์ใหญ่ใส่ได้)
@app.middleware("http")
async def guard_api(request: Request, call_next):
    if request.url.path.startswith("/api/") and request.method != "OPTIONS":
        try:
            size = int(request.headers.get("content-length") or 0)
        except ValueError:
            size = 0
        if size > MAX_BODY_BYTES:
            return JSONResponse({"detail": "ข้อมูลใหญ่เกินไป"}, status_code=413)
        problem = pin_problem(request)
        if problem:
            return JSONResponse({"detail": problem[1]}, status_code=problem[0])
    return await call_next(request)


# middleware ที่เพิ่มทีหลังจะอยู่ชั้นนอก: CORS อยู่นอก guard_api จึงตอบ preflight ได้ และใส่ header CORS ให้คำตอบ 401 ด้วย
app.add_middleware(GZipMiddleware, minimum_size=1000)
app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_methods=["GET", "POST", "PATCH", "PUT", "DELETE"],
    allow_headers=["content-type", "x-app-pin"],
    max_age=86400,  # ให้เบราว์เซอร์จำ preflight ไว้ 1 วัน มือถือไม่ต้องยิงซ้ำทุกครั้งที่บันทึก
)


# รูปใน /uploads ชื่อไม่ซ้ำทุกครั้งที่อัปโหลด จึงให้เบราว์เซอร์แคชได้ยาว ๆ
@app.middleware("http")
async def upload_headers(request: Request, call_next):
    resp = await call_next(request)
    if request.url.path.startswith("/uploads/"):
        resp.headers["X-Content-Type-Options"] = "nosniff"
        if resp.status_code == 200:
            resp.headers["Cache-Control"] = "public, max-age=31536000, immutable"
    return resp


app.mount("/uploads", StaticFiles(directory=UPLOAD_DIR), name="uploads")


# ---------- แปลงข้อผิดพลาดจากฐานข้อมูลเป็นข้อความที่อ่านรู้เรื่อง ----------
@app.exception_handler(psycopg.Error)
async def db_error(_: Request, e: psycopg.Error):
    msg = (e.diag.message_primary if e.diag else None) or str(e)
    if isinstance(e, errors.UniqueViolation):
        status = 409
    elif isinstance(e, (errors.IntegrityError, errors.DataError)):
        status = 400
    else:
        log.exception("database error")
        status = 500
    return JSONResponse({"detail": msg}, status_code=status)


# ---------- ตัวช่วย ----------
def table_cols(table: str) -> dict[str, str]:
    cols = COLUMNS.get(table)
    if cols is None:
        raise HTTPException(404, f"ไม่มีตาราง {table}")
    return cols


def clean(table: str, row: Any) -> dict[str, Any]:
    """เก็บเฉพาะคอลัมน์ที่มีจริง และห่อ jsonb ให้ psycopg ส่งเป็น JSON"""
    if not isinstance(row, dict):
        raise HTTPException(400, "ข้อมูลแต่ละแถวต้องเป็น object")
    cols = table_cols(table)
    unknown = set(row) - set(cols)
    if unknown:
        log.warning("ข้ามคอลัมน์ที่ไม่รู้จักใน %s: %s", table, sorted(unknown))
    out = {}
    for k, v in row.items():
        if k in cols:
            out[k] = Jsonb(v) if cols[k] == "jsonb" and v is not None else v
    return out


def select_rows(cur: psycopg.Cursor, table: str) -> list[dict]:
    table_cols(table)
    return cur.execute(sql.SQL("select * from {} order by id").format(sql.Identifier(table))).fetchall()


def insert_rows(cur: psycopg.Cursor, table: str, rows: list) -> None:
    # จัดกลุ่มแถวที่มีคอลัมน์ชุดเดียวกัน แล้ว insert ทีเดียวต่อกลุ่ม
    groups: dict[tuple, list[dict]] = defaultdict(list)
    for r in rows:
        c = clean(table, r)
        if "id" not in c:
            raise HTTPException(400, "ทุกแถวต้องมี id")
        groups[tuple(c)].append(c)
    # on conflict (id) do nothing: หน้าเว็บส่งซ้ำตอนเน็ตหลุดได้โดยไม่ error (id สร้างจากฝั่งเครื่อง)
    for cols, items in groups.items():
        q = sql.SQL("insert into {} ({}) values ({}) on conflict (id) do nothing").format(
            sql.Identifier(table),
            sql.SQL(", ").join(map(sql.Identifier, cols)),
            sql.SQL(", ").join(sql.Placeholder() * len(cols)),
        )
        cur.executemany(q, [[it[c] for c in cols] for it in items])


# ---------- endpoints ----------
@app.get("/health")
def health():
    with pool.connection() as conn:
        conn.execute("select 1")
    return {"ok": True}


@app.get("/api/all")
def get_all():
    """โหลดทุกตารางในคำขอเดียว (มือถือเปิดแอพเร็วกว่ายิงทีละตาราง)"""
    with pool.connection() as conn, conn.cursor() as cur:
        return {t: select_rows(cur, t) for t in TABLES}


@app.put("/api/all")
def replace_all(body: dict = Body(...)):
    """แทนข้อมูลทั้งหมด (นำเข้าไฟล์สำรอง / ล้างข้อมูล) ทำใน transaction เดียว พังกลางทางก็ไม่เสียของเดิม"""
    tables = body.get("tables")
    if not isinstance(tables, dict):
        raise HTTPException(400, "ต้องส่ง { tables: {...} }")
    for t in tables:
        table_cols(t)
    with pool.connection() as conn, conn.transaction(), conn.cursor() as cur:
        for t in reversed(TABLES):
            cur.execute(sql.SQL("delete from {}").format(sql.Identifier(t)))
        for t in TABLES:
            rows = tables.get(t) or []
            if not isinstance(rows, list):
                raise HTTPException(400, f"{t} ต้องเป็น array")
            if rows:
                insert_rows(cur, t, rows)
    return {"ok": True}


@app.get("/api/t/{table}")
def select(table: str):
    with pool.connection() as conn, conn.cursor() as cur:
        return select_rows(cur, table)


@app.post("/api/t/{table}")
def insert(table: str, rows: list = Body(...)):
    table_cols(table)
    if not rows:
        return {"ok": True}
    with pool.connection() as conn, conn.transaction(), conn.cursor() as cur:
        insert_rows(cur, table, rows)
    return {"ok": True}


@app.patch("/api/t/{table}/{row_id}")
def update(table: str, row_id: str, patch: dict = Body(...)):
    patch.pop("id", None)  # ไม่ให้เปลี่ยน id
    c = clean(table, patch)
    if not c:
        raise HTTPException(400, "ไม่มีคอลัมน์ให้แก้")
    q = sql.SQL("update {} set {} where id = %s").format(
        sql.Identifier(table),
        sql.SQL(", ").join(sql.SQL("{} = %s").format(sql.Identifier(k)) for k in c),
    )
    with pool.connection() as conn:
        conn.execute(q, [*c.values(), row_id])
    return {"ok": True}


@app.post("/api/t/{table}/delete")
def remove(table: str, body: dict = Body(...)):
    table_cols(table)
    ids = body.get("ids")
    if not isinstance(ids, list) or not all(isinstance(i, str) for i in ids):
        raise HTTPException(400, "ต้องส่ง { ids: [...] }")
    if ids:
        with pool.connection() as conn:
            conn.execute(sql.SQL("delete from {} where id = any(%s)").format(sql.Identifier(table)), (ids,))
    return {"ok": True}


# ---------- รูปโปรไฟล์ ----------
def image_ext(head: bytes) -> str | None:
    """ดูชนิดไฟล์จากเนื้อไฟล์จริง ไม่เชื่อนามสกุลหรือ content-type ที่ส่งมา"""
    if head.startswith(b"\xff\xd8\xff"):
        return "jpg"
    if head.startswith(b"\x89PNG\r\n\x1a\n"):
        return "png"
    if head[:4] == b"RIFF" and head[8:12] == b"WEBP":
        return "webp"
    return None


def remove_avatar_file(url: str | None) -> None:
    """ลบไฟล์รูปเก่า (เฉพาะไฟล์ที่เราเก็บเอง ลิงก์ภายนอกอย่าง Pinterest ไม่แตะ)"""
    prefix = "/uploads/avatars/"
    if not url or not url.startswith(prefix):
        return
    name = url[len(prefix):]
    if not name or Path(name).name != name:
        return
    try:
        (AVATAR_DIR / name).unlink(missing_ok=True)
    except OSError:
        log.warning("ลบรูปเก่าไม่ได้: %s", name)


def profile_avatar(conn: psycopg.Connection, pid: str) -> str:
    row = conn.execute("select avatar_url from profiles where id = %s", (pid,)).fetchone()
    if not row:
        raise HTTPException(404, "ไม่พบโปรไฟล์นี้")
    return row["avatar_url"]


@app.post("/api/profiles/{pid}/avatar")
def upload_avatar(pid: str, file: UploadFile = File(...)):
    data = file.file.read(AVATAR_MAX_BYTES + 1)
    if len(data) > AVATAR_MAX_BYTES:
        raise HTTPException(413, f"รูปใหญ่เกิน {AVATAR_MAX_BYTES // 1024 // 1024} MB")
    ext = image_ext(data[:16])
    if not ext:
        raise HTTPException(415, "รองรับเฉพาะรูป JPG, PNG หรือ WebP")

    safe_id = re.sub(r"[^A-Za-z0-9_-]", "", pid)[:40] or "p"
    name = f"{safe_id}-{secrets.token_urlsafe(9)}.{ext}"
    path = AVATAR_DIR / name
    url = f"/uploads/avatars/{name}"

    with pool.connection() as conn:
        old = profile_avatar(conn, pid)
        tmp = path.with_suffix(".part")
        tmp.write_bytes(data)
        tmp.replace(path)
        try:
            conn.execute("update profiles set avatar_url = %s where id = %s", (url, pid))
        except Exception:
            path.unlink(missing_ok=True)
            raise
    remove_avatar_file(old)
    return {"avatar_url": url}


@app.delete("/api/profiles/{pid}/avatar")
def delete_avatar(pid: str):
    with pool.connection() as conn:
        old = profile_avatar(conn, pid)
        conn.execute("update profiles set avatar_url = '' where id = %s", (pid,))
    remove_avatar_file(old)
    return {"avatar_url": ""}
