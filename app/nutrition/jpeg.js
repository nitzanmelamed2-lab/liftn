// ניקוי של קובץ JPEG (SAF-10), בלי מסך ובלי רשת. האפליקציה מנקה לפני השליחה, וה-Worker בודק שאכן נוקה.
// מיקום, מכשיר, תאריך ותמונה ממוזערת נשמרים במקטעי APP ו-COM. כאן הם נמחקים כולם, וגם מה שאחרי סוף התמונה.
export const MAX_PHOTO = 400_000; // בייטים. הגבול נבדק גם ב-Worker

const isExtra = (marker) => (marker >= 0xe0 && marker <= 0xef) || marker === 0xfe;

// מחזירה עותק נקי, או null אם זה לא JPEG שלם
export function cleanJpeg(bytes) {
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  const parts = [bytes.subarray(0, 2)];
  let at = 2, scans = 0;
  for (;;) {
    if (bytes[at] !== 0xff) return null;
    while (bytes[at + 1] === 0xff) at++; // מילוי
    const marker = bytes[at + 1];
    if (marker === 0xd9) { if (!scans) return null; parts.push(bytes.subarray(at, at + 2)); break; }
    const size = (bytes[at + 2] << 8) | bytes[at + 3];
    let end = at + 2 + size;
    if (!(size >= 2) || end > bytes.length) return null;
    if (marker === 0xda) {
      // נתוני התמונה: עד הסימן הבא. FF00 ו-RST הם חלק מהם
      scans++;
      for (;;) {
        end = bytes.indexOf(0xff, end);
        if (end < 0 || end + 1 >= bytes.length) return null;
        const next = bytes[end + 1];
        if (next !== 0 && next !== 0xff && !(next >= 0xd0 && next <= 0xd7)) break;
        end += next === 0xff ? 1 : 2;
      }
    }
    if (!isExtra(marker)) parts.push(bytes.subarray(at, end));
    at = end;
  }
  const clean = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let to = 0;
  for (const part of parts) { clean.set(part, to); to += part.length; }
  return clean;
}
