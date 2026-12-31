// מה הסוכן מקבל בכתב: הסקיל ותיאור הכלי ask_user (AGT-11, SAF-05, SAF-08).
// הבדיקה מוודאת שהכללים כתובים ושהם תואמים לקוד. אם הסוכן באמת פועל לפיהם אפשר לראות רק בריצה אמיתית.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { ADJACENT_REST_HOURS, PAIN_WINDOW_DAYS, REST_HOURS } from "../../app/agent/limits.js";
import { describeTools } from "../tools.js";

const skill = readFileSync(new URL("../../.claude/skills/weekly-coach/SKILL.md", import.meta.url), "utf8");
const section = (title) => skill.split(/^## /m).find((part) => part.startsWith(`${title}\n`)) ?? "";
const askUser = (runType) => describeTools(runType).find((tool) => tool.name === "ask_user").description;

test("AGT-11: הסקיל וכלי השאלה אוסרים שאלות על בריאות, בשני סוגי הריצה", () => {
  for (const text of [section("מה שואלים"), askUser("proposal"), askUser("execute")]) {
    assert.match(text, /לא שואלים על/);
    for (const topic of ["מצב רפואי", "כאב", "אבחנה", "טיפול", "ולא מה אמר איש מקצוע"]) assert.ok(text.includes(topic), topic);
    for (const allowed of ["על זמנים", "על העדפות", "אם להשאיר תרגיל מושהה"]) assert.ok(text.includes(allowed), allowed);
  }
});

test("AGT-11: השאלה עוסקת בשבוע שמתכננים", () => {
  assert.match(section("מה שואלים"), /השאלה עוסקת בשבוע שמתכננים.*כבר אושר.*ולא על השבועות שאחריו/);
  for (const runType of ["proposal", "execute"]) assert.match(askUser(runType), /בשבוע שמתכננים, ולא בשבועות שאחריו/);
});

test("SAF-05: הסקיל מפנה לדיווח שקיים במסך האימון, לאותו מספר ימים כמו בקוד", () => {
  const stop = section("מתי עוצרים");
  assert.match(stop, new RegExp(`דיווח מ-${PAIN_WINDOW_DAYS} הימים האחרונים`));
  assert.match(stop, /נשארים מושהים/);
  const button = stop.match(/במסך האימון, בכפתור "([^"]+)"/)[1];
  assert.ok(readFileSync(new URL("../../app/workouts/screens.js", import.meta.url), "utf8").includes(`"${button}")`), "אין כפתור כזה באפליקציה");
});

test("WRK-01: עיקרון המנוחה בסקיל זהה למספר השעות בקוד", () => {
  assert.match(section("העלאת עומס"), new RegExp(`אותה קבוצת שרירים משאירים לפחות ${REST_HOURS} שעות`));
  assert.match(section("העלאת עומס"), new RegExp(`הנימוק אומר ביושר שיש ביניהם פחות מ-${REST_HOURS} שעות, ולמה`));
  const save = describeTools("proposal").find((tool) => tool.name === "save_proposal").description;
  assert.match(save, new RegExp(`לפחות ${REST_HOURS} שעות.*${ADJACENT_REST_HOURS} שעות לפחות, ואז הנימוק אומר זאת`));
});
