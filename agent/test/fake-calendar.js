// מחליף את Google Calendar בבדיקות: רק הפעולות שאנחנו משתמשות בהן.
import { createServer } from "node:http";
import { israelInstant, israelTime } from "../../app/agent/dates.js";

export async function startFakeCalendar() {
  const calendars = new Map();
  const state = { calendars, writes: 0, failWrites: false, corrupt: false, pageSize: 2 };
  const events = (id) => calendars.get(id) ?? calendars.set(id, new Map()).get(id);
  const instant = (t) => (t.date ? israelInstant(t.date)
    : /(Z|[+-]\d\d:\d\d)$/.test(t.dateTime) ? new Date(t.dateTime) : israelInstant(t.dateTime.slice(0, 10), t.dateTime.slice(11, 16)));
  const ms = (t) => instant(t).getTime();
  // כמו Google: השעה חוזרת תמיד עם אזור זמן, גם אם נשלחה בלעדיו.
  const zoned = (t) => {
    if (t.date) return t;
    const { date, time } = israelTime(instant(t));
    const offset = (Date.parse(`${date}T${time}:00Z`) - ms(t)) / 3_600_000;
    return { ...t, dateTime: `${date}T${time}:00+0${offset}:00` };
  };
  const shown = (e) => ({ ...e, start: zoned(e.start), end: zoned(e.end) });

  const server = createServer(async (req, res) => {
    let body = "";
    for await (const chunk of req) body += chunk;
    const url = new URL(req.url, "http://x");
    const [, , calendarId, , eventId] = url.pathname.split("/").map(decodeURIComponent);
    const reply = (status, value) => { res.writeHead(status); res.end(JSON.stringify(value)); };
    if (state.down?.includes(calendarId)) return reply(404, {});
    const store = events(calendarId);
    if (req.method === "GET" && eventId) return store.has(eventId) ? reply(200, shown(store.get(eventId))) : reply(404, {});
    if (req.method === "GET") {
      await state.onList?.();
      const all = [...store.values()].filter((e) => e.status !== "cancelled"
        && ms(e.end) > Date.parse(url.searchParams.get("timeMin")) && ms(e.start) < Date.parse(url.searchParams.get("timeMax")));
      const start = Number(url.searchParams.get("pageToken") ?? 0);
      const end = start + state.pageSize;
      return reply(200, { items: all.slice(start, end).map(shown), ...(end < all.length && { nextPageToken: String(end) }) });
    }
    if (state.failWrites) return reply(500, {});
    const event = JSON.parse(body);
    if (req.method === "POST" && store.has(event.id)) return reply(409, {});
    if (req.method === "PUT" && !store.has(eventId)) return reply(404, {});
    state.writes += 1;
    const saved = { ...event, etag: String(state.writes), ...(state.corrupt && { summary: "אחר" }) };
    store.set(event.id, saved);
    return reply(200, saved);
  });
  await new Promise((resolve) => { server.listen(0, "127.0.0.1", resolve); });
  return Object.assign(state, {
    url: `http://127.0.0.1:${server.address().port}`,
    events,
    add: (calendarId, id, date, start, end, extra = {}) => events(calendarId).set(id, { id, status: "confirmed", etag: "0", summary: "אשר וכתוב עכשיו",
      start: { dateTime: `${date}T${start}:00`, timeZone: "Asia/Jerusalem" }, end: { dateTime: `${date}T${end}:00`, timeZone: "Asia/Jerusalem" }, ...extra }),
    snapshot: () => JSON.stringify([...calendars].map(([id, map]) => [id, [...map.values()]])),
    stop: () => new Promise((resolve) => { server.closeAllConnections(); server.close(resolve); }),
  });
}
