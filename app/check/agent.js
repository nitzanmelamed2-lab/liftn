// הצעות של הסוכן: הצגה, אישור ודחייה (UX-07 עד UX-09).
import {
  collection, doc, getDoc, getDocs, limit, orderBy, query, serverTimestamp, updateDoc,
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore-lite.js";
import { fixDirection } from "../bidi.js";

const $ = (id) => document.getElementById(id);
const STATUS = {
  pending: "ממתינה לאישור שלך",
  approved: "אושרה, ממתינה לביצוע",
  rejected: "נדחתה",
  cancelled: "בוטלה",
  expired: "פג תוקף",
  done: "בוצעה",
  failed: "נכשלה",
};
const PAIN_AREAS = {
  knee: "ברך", hip: "ירך", ankle: "קרסול", back: "גב", shoulder: "כתף", elbow: "מרפק", wrist: "שורש כף היד", neck: "צוואר",
};

// כל הטקסט נכנס כ-textContent, ולכן טקסט של הסוכן לא יכול להפוך לקוד בדף.
function el(tag, { className, text, ...props } = {}, children = []) {
  const node = Object.assign(document.createElement(tag), props);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = fixDirection(text);
  node.append(...children);
  return node;
}
const list = (items) => el("ul", {}, items.map((text) => el("li", { text })));

const formatDate = (date, options) =>
  new Date(date).toLocaleDateString("he-IL", { timeZone: "UTC", day: "numeric", month: "numeric", ...options });

function describeExercise({ name, sets, reps, weightKg }) {
  return `${name}: ${sets} סטים × ${reps} חזרות${weightKg ? `, ${weightKg} ק״ג` : ""}`;
}

function weekView(title, sessions) {
  const parts = sessions.flatMap((s) => [
    el("h5", { text: `${formatDate(s.date, { weekday: "long" })}${s.start ? ` ${s.start}` : ""}, ${s.name} (${s.minutes} דק׳)` }),
    list(s.exercises.map(describeExercise)),
  ]);
  return el("div", { className: "week" }, [
    el("h4", { text: title }),
    ...(parts.length ? parts : [el("p", { text: "אין אימונים השבוע." })]),
  ]);
}

function logView(log) {
  return el("details", {}, [
    el("summary", { text: "מה הסוכן בדק ושקל" }),
    el("h4", { text: "מה נבדק" }), list(log.checked),
    el("h4", { text: "חלופות שנשקלו" }), list(log.alternatives.map((a) => `${a.option}: ${a.whyNot}`)),
    el("h4", { text: "מה נבחר" }), el("p", { text: `${log.choice}\n${log.reason}` }),
  ]);
}

// מה קרה אחרי האישור. "בוצעה" מוצג רק אחרי שהשרת קרא את האירועים בחזרה.
function outcomeText({ status, eventCount, expiredReason }) {
  if (status === "done") return eventCount ? `היומן עודכן ונבדק. מספר האימונים ביומן: ${eventCount}.` : "היומן עודכן ונבדק: שבוע מנוחה.";
  if (status === "failed") return "העדכון של היומן לא הושלם, וייתכן שחלק מהאימונים נכתבו. כדאי לבדוק ביומן ולבקש הצעה חדשה.";
  if (status !== "expired" || !expiredReason) return "";
  if (expiredReason === "NOT_FREE") return "הזמן נתפס ביומן לפני הביצוע, ולכן שום דבר לא נכתב.";
  if (expiredReason === "PAST_TIME") return "מועד האימון הראשון עבר לפני הביצוע, ולכן שום דבר לא נכתב.";
  return "הנתונים השתנו לפני הביצוע, ולכן שום דבר לא נכתב.";
}

function proposalCard(ref, proposal, log) {
  const isOpen = proposal.status === "pending";
  const isLate = ["pending", "approved"].includes(proposal.status) && proposal.expiresAt.toMillis() <= Date.now();
  const badge = el("span", {
    className: "badge", tabIndex: -1, text: isLate ? "פג תוקף: מועד האימון הראשון כבר עבר" : STATUS[proposal.status] ?? proposal.status,
  });
  const error = el("p", { className: "message", role: "alert" });
  const actions = el("div", { className: "actions" });

  if (isOpen) {
    const button = (text, status, className) => {
      const node = el("button", { type: "button", text, className });
      node.addEventListener("click", async () => {
        const buttons = [...actions.children];
        buttons.forEach((b) => { b.disabled = true; });
        error.textContent = "";
        try {
          await updateDoc(ref, { status, decidedAt: serverTimestamp() });
          badge.textContent = STATUS[status];
          actions.remove();
          badge.focus();
        } catch (problem) {
          error.textContent = problem.code === "permission-denied"
            ? "ההחלטה לא נשמרה, כי ההצעה כבר השתנתה או שפג תוקפה. אפשר ללחוץ על רענון."
            : "ההחלטה לא נשמרה. כדאי לבדוק את החיבור לאינטרנט ולנסות שוב.";
          buttons.forEach((b) => { b.disabled = false; });
          node.focus();
        }
      });
      return node;
    };
    if (!isLate) actions.append(button("אישור ההצעה", "approved"));
    actions.append(button("דחיית ההצעה", "rejected", "secondary"));
  }

  const areas = (proposal.painAreas ?? []).map((area) => PAIN_AREAS[area] ?? "אזור אחר");
  return el("article", { className: "card" }, [
    el("h3", { text: `הצעה של הסוכן לשבוע ${formatDate(proposal.weekFrom)} עד ${formatDate(proposal.weekTo)}` }),
    el("p", {}, [badge]),
    ...(outcomeText(proposal) ? [el("p", { className: "outcome", text: outcomeText(proposal) })] : []),
    el("p", { text: proposal.summary }),
    ...(areas.length ? [el("p", {
      className: "notice",
      text: `דיווחת על כאב (${areas.join(", ")}). העומס באזור לא יעלה. מומלץ לפנות לאיש או אשת מקצוע לפני שממשיכים לאמץ אותו.`,
    })] : []),
    el("h4", { text: "למה" }), el("p", { text: proposal.reason }),
    el("div", { className: "compare" }, [
      weekView("לפני: התוכנית הקבועה", proposal.before), weekView("אחרי: ההצעה", proposal.after),
    ]),
    ...(log ? [logView(log)] : []),
    error,
    actions,
  ]);
}

let latestLoad = 0;

export async function loadProposals(db, uid) {
  const load = ++latestLoad;
  $("proposals").replaceChildren();
  $("agent-status").textContent = uid ? "טוענת הצעות…" : "";
  if (!uid) return;
  try {
    const mine = (name) => collection(db, "users", uid, name);
    const [proposals, questions] = await Promise.all([
      getDocs(query(mine("proposals"), orderBy("createdAt", "desc"), limit(5))),
      getDocs(query(mine("agentQuestions"), orderBy("createdAt", "desc"), limit(1))),
    ]);
    const logs = await Promise.all(proposals.docs.map(async (d) =>
      (await getDoc(doc(db, "users", uid, "agentRuns", d.data().runId))).data()?.log));
    if (load !== latestLoad) return; // בינתיים היה רענון או יציאה

    const cards = proposals.docs.map((d, i) => proposalCard(d.ref, d.data(), logs[i]));
    const question = questions.docs[0]?.data();
    const newest = proposals.docs[0]?.data().createdAt.toMillis() ?? 0;
    if (question && question.createdAt.toMillis() > newest) {
      cards.unshift(el("article", { className: "card" }, [
        el("h3", { text: "הסוכן שואל לפני שהוא מציע" }),
        el("p", { text: question.question }), el("p", { text: question.why }),
      ]));
    }
    $("proposals").replaceChildren(...cards);
    $("agent-status").textContent = cards.length ? "" : "אין עדיין הצעות.";
  } catch (error) {
    if (load !== latestLoad) return;
    $("agent-status").textContent = `ההצעות לא נטענו (${error.code ?? "שגיאה"}). אפשר ללחוץ על רענון.`;
  }
}
