// בונה את dist: דף כניסה גלוי, וכל הקוד, התפריט והמתכונים מוצפנים ב-app.enc.
// הסיסמה מגיעה רק ממשתנה הסביבה APP_PASSWORD.
import { readFileSync, writeFileSync, rmSync, mkdirSync, copyFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { deriveRaw, importKey, encrypt, tidy } from '../login/crypto.js';
const pw = tidy(process.env.APP_PASSWORD || '');
if (pw.length < 12) { console.error('הסוד APP_PASSWORD חסר או קצר מ-12 תווים.'); process.exit(1); }
const at = p => new URL('../' + p, import.meta.url), read = p => readFileSync(at(p), 'utf8');

const seen = new Map();
const visit = name => { if (seen.has(name)) return; const code = read('public/' + name);
  for (const [, f] of code.matchAll(/from '\.\/([\w-]+\.js)'/g)) visit(f); seen.set(name, code); };
visit('app.js');

rmSync(at('dist'), { recursive: true, force: true }); mkdirSync(at('dist'));
const enc = await encrypt(await importKey(await deriveRaw(pw)), JSON.stringify([...seen]));
writeFileSync(at('dist/app.enc'), enc);
writeFileSync(at('dist/index.html'), read('public/index.html').replace(/<meta name="claude:search"[^>]*>\n/, '').replace('src="app.js"', 'src="login.js"'));
for (const f of ['style.css', 'logo.svg', 'manifest.json', 'icon-192.png', 'icon-512.png']) copyFileSync(at('public/' + f), at('dist/' + f));
for (const f of ['login.js', 'crypto.js']) copyFileSync(at('login/' + f), at('dist/' + f));
const files = ['./', 'style.css', 'login.js', 'crypto.js', 'app.enc', 'logo.svg', 'manifest.json', 'icon-192.png'];
writeFileSync(at('dist/sw.js'), read('public/sw.js').replace(/const C = .*/, `const C = 'anatnt-${createHash('sha256').update(enc).digest('hex').slice(0, 12)}', FILES = ${JSON.stringify(files)};`));
console.log('dist מוכן');
