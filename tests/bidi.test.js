// UX-12: מספרים בטקסט של הסוכן מוצגים בסדר הנכון.
import assert from "node:assert/strict";
import { test } from "node:test";
import { fixDirection } from "../app/bidi.js";

const visible = (text) => fixDirection(text).replaceAll("\u2066", "[").replaceAll("\u2069", "]").replaceAll("\u200F", "");

test("חץ בין מספרים מצביע בכיוון הקריאה בעברית", () => {
  assert.equal(visible("לחיצת רגליים 80→82.5 ק״ג"), "לחיצת רגליים 80 ← 82.5 ק״ג");
  assert.equal(visible("80 ק״ג -> 82.5 ק״ג"), "80 ק״ג ← 82.5 ק״ג");
  assert.equal(visible("3×10→3×12"), "[3×10] ← [3×12]");
});

test("טווח נכתב במילה, וכפל או רצף נשארים יחידה אחת", () => {
  assert.equal(visible("אימונים ב-6-24.12"), "אימונים ב-6 עד 24.12");
  assert.equal(visible("6.12–24.12"), "6.12 עד 24.12");
  assert.equal(visible("6.12 - 24.12"), "6.12 עד 24.12");
  assert.equal(visible("30-45 דקות, 3 x 10"), "30 עד 45 דקות, [3 x 10]");
  assert.equal(visible("12-10-8 חזרות, 2026-12-28"), "[12-10-8] חזרות, [2026-12-28]");
});

test("טקסט תקין לא משתנה", () => {
  for (const text of ["מ-80 ל-82.5 ק״ג", "מ-6.12 עד 24.12", "3 סטים × 10 חזרות, 40 ק״ג", "עלה ל-80 - 3 סטים", "10, 9, 8 חזרות", ""]) {
    assert.equal(fixDirection(text), text);
  }
});
