// טוען מצב בדיקה סינתטי לחשבון בדיקה אחד, במקום הנתונים הקודמים שלו.
import { addDays, nextWeek, weekday } from "./dates.js";
import { MEMORY, PLAN, SCENARIOS, setsFor } from "./scenarios.js";

export async function seedScenario({ db, uid, calendarId, today }, scenarioName) {
  const scenario = SCENARIOS[scenarioName];
  const root = db.collection("users").doc(uid);
  const batch = db.batch();

  // הצעות וזיכרון מנתונים קודמים כבר לא נכונים. לא מוחקים אותם, רק מוציאים משימוש.
  const [proposals, memories] = await Promise.all([
    root.collection("proposals").where("status", "in", ["pending", "approved"]).get(),
    root.collection("coachMemory").where("active", "==", true).get(),
  ]);
  proposals.docs.forEach((d) => batch.update(d.ref, { status: "expired" }));
  memories.docs.forEach((d) => batch.update(d.ref, { active: false }));

  batch.set(root.collection("trainingPlan").doc("current"), PLAN);
  batch.set(root.collection("coachMemory").doc("seed"), { ...MEMORY, date: addDays(today, -21), active: true });

  scenario.weeks.forEach((week, index) => {
    const isLast = index === scenario.weeks.length - 1;
    for (const session of PLAN.sessions) {
      // הפעם האחרונה שהיום הזה בשבוע חל לפני היום, ומשם אחורה.
      const daysAgo = ((weekday(today) - session.weekday + 6) % 7) + 1;
      const done = week[session.sessionId];
      batch.set(root.collection("workouts").doc(`seed-${index}-${session.sessionId}`), {
        date: addDays(today, -daysAgo - 7 * (scenario.weeks.length - 1 - index)),
        sessionId: session.sessionId,
        name: session.name,
        status: done ? "done" : "missed",
        exercises: done
          ? session.exercises.map((e) => ({ exerciseId: e.exerciseId, sets: setsFor(e, done) })) : [],
        pain: isLast
          ? scenario.pain.filter((p) => p.sessionId === session.sessionId).map(({ sessionId, ...p }) => p) : [],
      });
    }
  });

  const { from } = nextWeek(today);
  batch.set(db.collection("testCalendars").doc(calendarId), {
    events: Object.entries(scenario.calendar).flatMap(([day, events]) =>
      events.map((e) => ({ ...e, date: addDays(from, Number(day)) }))),
  });
  await batch.commit();
}
