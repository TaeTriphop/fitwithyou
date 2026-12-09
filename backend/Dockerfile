# image เล็ก: python slim + psycopg แบบ binary (ไม่ต้องลง gcc / libpq-dev)
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1

WORKDIR /app
COPY requirements.txt .
RUN pip install -r requirements.txt \
 && useradd --system --uid 10001 app \
 && mkdir -p /app/uploads/avatars && chown -R app /app/uploads

COPY app ./app
USER app
EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/health', timeout=4)"

# worker เดียวพอสำหรับ 2 คน (ตัวนับรหัสผิดอยู่ในหน่วยความจำ ถ้าเพิ่ม worker จะนับแยกกัน)
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--proxy-headers", "--no-server-header"]
