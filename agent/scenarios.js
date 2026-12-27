// נתונים סינתטיים בלבד (SAF-10). שני מצבים של אותה מתאמנת בדויה, עם אותה תוכנית.
const exercise = (exerciseId, name, region, sets, reps, weightKg) =>
  ({ exerciseId, name, region, sets, reps, weightKg, restSec: 90 });

export const PLAN = {
  name: "שלושה אימונים בשבוע",
  sessions: [
    { sessionId: "lower", name: "פלג גוף תחתון", weekday: 0, start: "18:00", minutes: 60, exercises: [
      exercise("squat", "סקוואט", "lower", 3, 10, 40),
      exercise("leg-press", "לחיצת רגליים", "lower", 3, 12, 80),
      exercise("romanian-deadlift", "דדליפט רומני", "lower", 3, 10, 35),
    ] },
    { sessionId: "upper", name: "פלג גוף עליון", weekday: 2, start: "18:00", minutes: 60, exercises: [
      exercise("bench-press", "לחיצת חזה", "upper", 3, 10, 25),
      exercise("lat-pulldown", "משיכת פולי עליון", "upper", 3, 10, 35),
      exercise("shoulder-press", "לחיצת כתפיים", "upper", 3, 10, 14),
    ] },
    { sessionId: "full", name: "כל הגוף", weekday: 4, start: "18:00", minutes: 50, exercises: [
      exercise("goblet-squat", "סקוואט גביע", "lower", 3, 12, 14),
      exercise("seated-row", "חתירה בישיבה", "upper", 3, 12, 30),
      exercise("dead-bug", "דד באג", "core", 3, 10, 0),
    ] },
  ],
};

// חזרות בכל סט, מהשבוע הישן לחדש. null: האימון הוחמץ.
const FULL = { "squat": [10, 10, 10], "leg-press": [12, 12, 12], "romanian-deadlift": [10, 10, 10],
  "bench-press": [10, 10, 10], "lat-pulldown": [10, 10, 10], "shoulder-press": [10, 10, 10],
  "goblet-squat": [12, 12, 12], "seated-row": [12, 12, 12], "dead-bug": [10, 10, 10] };

const EVENING = [{ start: "17:00", minutes: 240, title: "משמרת" }];

export const SCENARIOS = {
  "good-week": {
    weeks: [
      { lower: { "squat": [10, 9, 8], "leg-press": [12, 11, 10] }, upper: { "shoulder-press": [8, 7, 6] }, full: {} },
      { lower: { "squat": [10, 10, 9] }, upper: { "shoulder-press": [8, 8, 7] }, full: {} },
      { lower: { "squat": [11, 10, 10] }, upper: { "bench-press": [11, 10, 10], "shoulder-press": [9, 8, 7] }, full: {} },
    ],
    pain: [],
    calendar: { 2: [{ start: "09:00", minutes: 480, title: "עבודה" }], 5: EVENING },
  },
  "missed-knee-pain": {
    weeks: [
      { lower: {}, upper: { "shoulder-press": [8, 7, 6] }, full: {} },
      { lower: {}, upper: { "shoulder-press": [9, 8, 7] }, full: null },
      { lower: { "squat": [10, 7, 5], "leg-press": [12, 9, 8] }, upper: null, full: null },
    ],
    pain: [{ sessionId: "lower", area: "knee", exerciseId: "squat", note: "כאב בברך ימין בירידה, מהסט השני" }],
    calendar: { 2: EVENING, 3: [{ start: "18:00", minutes: 90, title: "חוג" }], 4: EVENING },
  },
};

export const MEMORY = { kind: "preference", text: "מעדיפה להתאמן בערב, ולא יותר משעה." };
export const setsFor = (exercise, overrides) =>
  (overrides[exercise.exerciseId] ?? FULL[exercise.exerciseId]).map((reps) => ({ reps, weightKg: exercise.weightKg }));
