// ย่อรูปฝั่งมือถือก่อนอัปโหลด: ตัดเป็นสี่เหลี่ยมจัตุรัสตรงกลาง แล้วบันทึกเป็น JPEG ขนาดเล็ก
// (รูปจากกล้องมือถือ 3–5 MB เหลือราว 30–60 KB และข้อมูล EXIF เช่น ตำแหน่ง GPS จะหายไปด้วย)

async function decode(file) {
  // createImageBitmap หมุนรูปตาม EXIF ให้เองในเบราว์เซอร์ปัจจุบัน
  if (globalThis.createImageBitmap) {
    try {
      return await createImageBitmap(file, { imageOrientation: 'from-image' });
    } catch {}
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function squareJpeg(file, size = 512, quality = 0.85) {
  if (!file || !/^image\//.test(file.type || 'image/')) throw new Error('ไฟล์นี้ไม่ใช่รูปภาพ');
  let src;
  try {
    src = await decode(file);
  } catch {
    throw new Error('เปิดรูปนี้ไม่ได้ ลองเลือกรูปอื่น หรือถ่ายภาพหน้าจอรูปนั้นแล้วเลือกใหม่');
  }
  const w = src.width || src.naturalWidth;
  const h = src.height || src.naturalHeight;
  const side = Math.min(w, h);
  const out = Math.min(size, side);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = out;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.fillStyle = '#FFFFFF'; // รูป PNG โปร่งใส ไม่ให้กลายเป็นพื้นดำ
  ctx.fillRect(0, 0, out, out);
  ctx.drawImage(src, (w - side) / 2, (h - side) / 2, side, side, 0, 0, out, out);
  src.close?.();
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
  if (!blob) throw new Error('ย่อรูปไม่สำเร็จ ลองอีกครั้ง');
  return blob;
}
