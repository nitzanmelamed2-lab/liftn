import { deriveRaw, importKey, decrypt } from './crypto.js';
const KEY = 'anatnt-key', view = document.querySelector('#view'), fab = document.querySelector('#fab');
fab.hidden = true;
const store = { get: () => { try { return localStorage.getItem(KEY); } catch { return null; } },
  set: v => { try { v ? localStorage.setItem(KEY, v) : localStorage.removeItem(KEY); } catch { /* בלי אחסון: תידרש סיסמה בכל פתיחה */ } } };
const b64 = u => btoa(String.fromCharCode(...u)), unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));

let data;
async function load() {
  if (data) return data;
  const r = await fetch('app.enc'); if (!r.ok) throw new Error('load');
  return data = new Uint8Array(await r.arrayBuffer());
}
// הקבצים מגיעים לפי סדר התלות, ולכן כל ייבוא כבר קיבל כתובת
async function start(json) {
  const urls = {};
  let last;
  for (const [name, code] of JSON.parse(json))
    last = urls[name] = URL.createObjectURL(new Blob([code.replace(/from '\.\/([\w-]+\.js)'/g, (_, f) => `from '${urls[f]}'`)], { type: 'text/javascript' }));
  await import(last);
}
function form(msg = '') {
  view.innerHTML = `<form class="login" id="login"><img src="logo.svg" alt="" width="150" height="150"><h1>AnaTNT</h1>
  <label>סיסמה<input id="pw" type="password" autocomplete="current-password" autocapitalize="off" dir="auto"></label>
  <label class="check"><input id="show" type="checkbox"><span>הצגת הסיסמה</span></label>
  <p class="danger" id="perr" role="alert">${msg}</p><button class="btn">כניסה</button></form>`;
  const pw = document.querySelector('#pw'), err = document.querySelector('#perr'), btn = view.querySelector('.btn');
  document.querySelector('#show').onchange = e => { pw.type = e.target.checked ? 'text' : 'password'; };
  document.querySelector('#login').onsubmit = async e => {
    e.preventDefault(); if (!pw.value.trim()) { err.textContent = 'צריך להקליד סיסמה.'; return pw.focus(); }
    btn.disabled = true; btn.textContent = 'בודקת...'; err.textContent = '';
    const fail = t => { err.textContent = t; btn.disabled = false; btn.textContent = 'כניסה'; };
    let d, raw, json;
    try { d = await load(); } catch { return fail('אין חיבור לאינטרנט. אפשר לנסות שוב.'); }
    try { raw = await deriveRaw(pw.value); json = await decrypt(await importKey(raw), d); } catch { fail('הסיסמה לא נכונה. אפשר לנסות שוב.'); return pw.select(); }
    store.set(b64(raw)); await start(json);
  };
}
const saved = store.get();
if (!saved) form();
else {
  let d, json;
  try { d = await load(); } catch { form('אין חיבור לאינטרנט. אפשר לנסות שוב.'); }
  if (d) {
    try { json = await decrypt(await importKey(unb64(saved)), d); } catch { store.set(null); form('הסיסמה הוחלפה. צריך להקליד את החדשה.'); }
    if (json) await start(json);
  }
}
