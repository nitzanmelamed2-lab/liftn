// השיחה עם המאמנות: נשמרת רק בלשונית הפתוחה, ונמחקת ביציאה. בלי מסך, כדי שתשובה תגיע גם אם עברו למסך אחר.
const KEY = "liftn-chat";
const KEEP = 50;
// גרסת ההודעה שלפני השיחה. כשהיא משתנה, מי שכבר אישרה רואה אותה שוב
const NOTICE = 2;
// אותם גבולות כמו ב-worker/src/input.js. בדיקה אוטומטית מוודאת שהם שווים
export const HISTORY = 8, HISTORY_CHARS = 1000;

export const historyOf = (messages) => messages.slice(-HISTORY).map(({ from, text }) => ({ from, text: text.slice(0, HISTORY_CHARS).trim() }));
// הודעות שהשרת צירף בקוד: אזהרת תרגיל או כאב שמור. כל אחת פעם אחת בשיחה, אלא אם שאלו על התרגיל שוב.
export function newNotes(notes = [], messages) {
  const shown = new Set(messages.flatMap((m) => m.notes ?? []).map((note) => note.id));
  return notes.filter((note) => note.asked || !shown.has(note.id)).map(({ id, text }) => ({ id, text }));
}
export const forgetChat = (storage) => { try { storage.removeItem(KEY); } catch { /* הדפדפן חוסם שמירה */ } };

// send: פונקציה ששולחת { message, coach, address, history } ומחזירה את תשובת השרת
export function createChat({ uid, coach, storage, send }) {
  let saved = null, closed = false;
  try { saved = JSON.parse(storage.getItem(KEY)); } catch { /* אין שיחה שמורה */ }
  if (saved?.uid !== uid) saved = null;
  let accepted = saved?.accepted === NOTICE, messages = saved?.messages ?? [];
  const chat = {
    coach, onchange: null, pending: null, // pending: { text, coach } בזמן שמחכים לתשובה
    messages: () => messages,
    accepted: () => accepted,
    accept() { accepted = true; keep(); },
    // מחזירה את תשובת השרת, או null אם אין למי להציג אותה
    async ask(message, address) {
      if (chat.pending || closed) return null;
      const asked = chat.coach, waiting = { text: message, coach: asked };
      chat.pending = waiting;
      chat.onchange?.();
      const result = await send({ message, coach: asked, address, history: historyOf(messages) });
      if (closed || chat.pending !== waiting) return null; // יצאו, או התחילו שיחה חדשה
      chat.pending = null;
      // הודעה שנכשלה לא נכנסת לשיחה, ולכן לא נשלחת בהיסטוריה
      if (result.ok) {
        const notes = newNotes(result.notes, messages);
        messages = [...messages, { from: "user", text: message }, { from: asked, text: result.reply, ...(result.fixed && { fixed: true }), ...(notes.length && { notes }) }].slice(-KEEP);
      }
      keep();
      chat.onchange?.();
      return result;
    },
    restart() { messages = []; chat.pending = null; keep(); chat.onchange?.(); },
    close() { closed = true; messages = []; chat.pending = chat.onchange = null; forgetChat(storage); },
  };
  function keep() { try { storage.setItem(KEY, JSON.stringify({ uid, accepted: accepted ? NOTICE : 0, messages })); } catch { /* ממשיכים בזיכרון */ } }
  return chat;
}
