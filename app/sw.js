// פתיחת האפליקציה בלי אינטרנט (UX-05). עם חיבור תמיד נטענת הגרסה החדשה, והעותק משמש רק כשאין רשת.
const CACHE = "liftn-2", WAIT_MS = 5000;
const FIREBASE = "https://www.gstatic.com/firebasejs/";
const HOME = new URL("./", self.location).href;
// הדמויות כבדות, ודף הבדיקה עובד רק עם חיבור
const SKIP = ["avatar/model/", "vendor/three.js", "check/", "sw.js"].map((path) => HOME + path);
// נשמרים כבר בביקור הראשון, גם אם עוד לא הוצגו: פונטים, מאמנות, תמונות קטנות והציור הכללי למאכל
const LOOKS = ["nutrition/drawings/plate.webp", "ui/fonts/google-sans-400-700.woff2", "ui/fonts/gveret-levin-400.woff2", "ui/brand/liftn-logo-small.svg",
  ...["lia", "nitzan"].flatMap((coach) => [`${coach}-cutout`, `thumb-${coach}-upper`, `thumb-${coach}-legs`]).map((name) => `ui/photos/${name}.webp`)].map((path) => HOME + path);
const ours = (url) => url.startsWith(FIREBASE) || (url.startsWith(HOME) && !SKIP.some((path) => url.startsWith(path)));
const keyOf = (request) => (request.mode === "navigate" ? new URL(request.url).origin + new URL(request.url).pathname : request.url);

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil((async () => {
  for (const name of await caches.keys()) if (name !== CACHE) await caches.delete(name);
  await self.clients.claim();
})()));

// הקבצים שנטענו לפני שהקובץ הזה התחיל לעבוד
self.addEventListener("message", (event) => event.waitUntil((async () => {
  const cache = await caches.open(CACHE);
  await Promise.all([...new Set([...event.data, ...LOOKS])].filter(ours).map(async (url) => {
    if (await cache.match(url)) return;
    const response = await fetch(url).catch(() => null);
    if (response?.ok) await cache.put(url, response);
  }));
})()));

async function answer(event) {
  const { request } = event, cache = await caches.open(CACHE), key = keyOf(request), saved = await cache.match(key);
  if (saved && key.startsWith(FIREBASE)) return saved; // מספר הגרסה בכתובת, ולכן הקובץ לא משתנה
  const fresh = fetch(request).then((response) => {
    if (response.ok) event.waitUntil(cache.put(key, response.clone()));
    return response;
  });
  if (!saved) return fresh;
  event.waitUntil(fresh.catch(() => {}));
  return Promise.race([fresh.catch(() => saved), new Promise((resolve) => { setTimeout(() => resolve(saved), WAIT_MS); })]);
}
self.addEventListener("fetch", (event) => {
  if (event.request.method === "GET" && ours(keyOf(event.request))) event.respondWith(answer(event));
});
