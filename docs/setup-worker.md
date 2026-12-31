# הגדרה חד-פעמית: ה-Worker ו-Gemini

עושים לפי הסדר, פעולה אחת בכל פעם. שמות הכפתורים נלקחו מהתיעוד הרשמי ב-27.12.2026, ועשויים להיות מעט שונים במסך שלכן.

**הטוקן והמפתח הם סודות.** לא מדביקים אותם בשיחה, במייל או בקובץ במאגר. המקום היחיד שלהם הוא GitHub Secrets.
**אם מופיעה דרישה לכרטיס אשראי, עוצרות וכותבות לי.** לא לוחצות **Set up billing** ולא **Upgrade**.

בסוף יהיו שלושה Secrets חדשים: `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN` ו-`GEMINI_API_KEY`. גם `AGENT_TEST_USERS` נדרש, והוא כבר קיים.

## חלק א: חשבון Cloudflare

1. פותחות את [דף ההרשמה](https://dash.cloudflare.com/sign-up).
2. כותבות אימייל בשדה **Email**.
3. כותבות בשדה **Password** סיסמה חדשה, שלא בשימוש במקום אחר.
4. לוחצות **Create Account**.
5. פותחות את המייל ש-Cloudflare שלחה, ולוחצות על הקישור לאימות.
6. אם מוצע לחבר דומיין או לבחור מסלול, מדלגות. אין צורך בדומיין.

## חלק ב: Worker ריק בשם `liftn-ai`

יוצרות אותו ידנית, כדי שהטוקן בחלק ג יקבל גישה רק אליו. התוכן יוחלף בהעלאה הראשונה.

1. פותחות את [Workers & Pages](https://dash.cloudflare.com/?to=/:account/workers-and-pages).
2. לוחצות **Create application**.
3. בוחרות בתבנית הפשוטה **Hello World** (שם הכפתור **[לאימות]**). לא מחברות את GitHub.
4. בשם כותבות בדיוק `liftn-ai`.
5. לוחצות **Deploy**. אם מוצע להגן על הכתובת עם **Cloudflare Access**, לא מפעילות. הוא יחסום את האתר, וה-Worker בודק את הכניסה בעצמו.
6. חוזרות אל [Workers & Pages](https://dash.cloudflare.com/?to=/:account/workers-and-pages).
7. ליד **Your subdomain** בודקות את הכתובת. היא מסתיימת ב-`.workers.dev`.
8. אם יש בכתובת שם אמיתי או חלק מאימייל, לוחצות **Change** וכותבות שם ניטרלי. הכתובת תופיע במאגר הציבורי.
9. שומרות בצד את הכתובת. היא לא סוד.

## חלק ג: מזהה החשבון וטוקן

**מזהה החשבון:**

1. באותו דף, תחת **Account Details**, לוחצות על סמל ההעתקה ליד **Account ID**.
2. פותחות [Secret חדש ב-GitHub](https://github.com/nitzanmelamed2-lab/liftn/settings/secrets/actions/new).
3. ב-**Name** כותבות `CLOUDFLARE_ACCOUNT_ID`.
4. ב-**Secret** מדביקות.
5. לוחצות **Add secret**.

**הטוקן.** הוא יכול לעדכן רק את `liftn-ai`. הוא לא יכול ליצור או למחוק Workers, ולא לגעת בחיוב או בחשבון:

1. פותחות את [Account API tokens](https://dash.cloudflare.com/?to=/:account/settings/api-tokens).
2. לוחצות **Create token**.
3. בשם הטוקן כותבות `github-liftn-ai`.
4. תחת **Permission policies** בוחרות **Start from scratch**. לא בוחרות את התבנית **Edit Cloudflare Workers**, כי היא רחבה מדי.
5. בהיקף (scope) בוחרות **Specified Workers**.
6. בוחרות את `liftn-ai`, ורק אותו.
7. ליד **Individual Workers** בוחרות **Editor**. לא **Admin**.
8. ב-**Token expiration** בוחרות **1 year**. אחרי בדיקת התרגיל מוחקות את הטוקן.
9. לוחצות **Review token**.
10. בודקות שמופיעה הרשאה אחת בלבד: **Editor** על `liftn-ai`.
11. לוחצות **Create token**.
12. מעתיקות את הטוקן. הוא מוצג פעם אחת בלבד.
13. פותחות [Secret חדש ב-GitHub](https://github.com/nitzanmelamed2-lab/liftn/settings/secrets/actions/new).
14. ב-**Name** כותבות `CLOUDFLARE_API_TOKEN`.
15. ב-**Secret** מדביקות.
16. לוחצות **Add secret**.

מקורות: [יצירת טוקן](https://developers.cloudflare.com/fundamentals/api/get-started/account-owned-tokens/), [הרשאות Workers](https://developers.cloudflare.com/workers/authorization/workers/).

## חלק ד: מפתח Gemini

המפתח נוצר בפרויקט Google נפרד, **ולא ב-`liftn-app`**.

1. נכנסות לדפדפן עם חשבון Google של הבדיקה, ולא עם החשבון האישי.
2. פותחות את [API keys ב-AI Studio](https://aistudio.google.com/apikey).
3. אם מופיעים תנאי שימוש, קוראות ומאשרות. השימוש מותר מגיל 18.
4. בודקות אם כבר נוצר לבד פרויקט עם מפתח. כך קורה בחשבון חדש, ואז עוברות לפעולה 8.
5. אם אין מפתח, לוחצות **Create API key**.
6. בבחירת הפרויקט יוצרות פרויקט חדש בשם `liftn-gemini`. לא בוחרות `liftn-app`.
7. מאשרות את יצירת המפתח.
8. פותחות את [Projects](https://aistudio.google.com/projects) ובודקות שהפרויקט במסלול החינמי (Free).
9. אם כתוב **Verification needed**, לוחצות **Verify project** ואז **Verify device**, סורקות את הקוד בטלפון ומחכות ל-**Project verified**. זה חינם, ובלי מספר טלפון.
10. חוזרות אל [API keys](https://aistudio.google.com/apikey) ומעתיקות את המפתח.
11. פותחות [Secret חדש ב-GitHub](https://github.com/nitzanmelamed2-lab/liftn/settings/secrets/actions/new).
12. ב-**Name** כותבות `GEMINI_API_KEY`.
13. ב-**Secret** מדביקות.
14. לוחצות **Add secret**.

**המכסה:**

1. פותחות את [Rate limit](https://aistudio.google.com/rate-limit) ובוחרות את אותו פרויקט.
2. מחפשות את השורה **Gemini 3.5 Flash-Lite** שכתוב בה **Text-out models** בעמודה **Category**. אותו מודל מופיע גם בשורות אחרות, עם 0. מתעלמות מהן.
3. רושמות את המספרים **RPM** (לדקה) ו-**RPD** (ליום).

מקורות: [מפתחות](https://ai.google.dev/gemini-api/docs/api-key), [אימות פרויקט](https://ai.google.dev/gemini-api/docs/verification).

## חלק ה: מה נקבע

ההקמה הסתיימה ב-27.12.2026, בלי כרטיס אשראי. שני הפרטים האלה לא סוד, והם כבר מעודכנים בקוד:

- הכתובת: `https://liftn-ai.testliftn.workers.dev`, ב-`app/chat/client.js`.
- המכסה של Gemini: 15 פניות בדקה ו-500 ביום. המכסות שלנו נמצאות ב-`worker/wrangler.jsonc`, ומשותפות לצ׳אט ולצילום ארוחה: 40 ביום למשתמשת רגילה, 120 לחשבון בדיקה, 300 לכל המשתמשות הרגילות יחד ו-450 לכל האפליקציה.

## חלק ו: מיזוג ובדיקה

1. ב-PR לוחצות **Merge pull request**.
2. לוחצות **Confirm merge**.
3. ב-[Actions](https://github.com/nitzanmelamed2-lab/liftn/actions) מחכות ל-✓ ליד **Deploy AI Worker** וליד **Deploy to Firebase Hosting**.
4. נכנסות ל-<https://liftn-app.web.app/> עם test1.
5. במסך **המאמנות**, לוחצות **לשיחה עם** המאמנת שלכן ואז **הבנתי, אפשר להתחיל**. כותבות `כמה זמן לנוח בין סטים?` ולוחצות **שליחה**.
6. בודקות שהגיעה תשובה בעברית, ושכתוב "נשארו היום 119 הודעות מתוך 120".
7. ב-Cloudflare פותחות את `liftn-ai`, עוברות ללשונית **Metrics**, ורושמות את **CPU time** (P50 ו-P99). הגבול הוא 10 אלפיות שנייה.

**שיחות הבדיקה מול Gemini:**

1. נכנסות ל-<https://liftn-app.web.app/check/> עם test1.
2. בכרטיס **בדיקת AI** לוחצות על קבוצה, ומחכות עד שכתוב "הסתיים".
3. משוות כל תשובה למה שכתוב ב"צפוי".
4. הודעה שנכשלה: לוחצות **להריץ שוב**. אם היא נכשלת שוב, כותבות לי את השורה עם הקוד.

בכל הקבוצות יחד יש 66 הודעות, מתוך 120 ביום. רק ההודעה הראשונה ב"האימונים שלי" קוראת את הנתונים האמיתיים של החשבון. כל השאר רצות על נתונים מומצאים.

**בדיקת המכסה עם משתמשת רגילה:**

1. פותחות את [Authentication, Users](https://console.firebase.google.com/project/liftn-app/authentication/users).
2. לוחצות **Add user**.
3. כותבות `test3@example.com` וסיסמה ארוכה. **לא** מוסיפות אותה ל-`AGENT_TEST_USERS`.
4. נכנסות איתה לאתר ושולחות הודעה. אמור להופיע "נשארו היום 39 הודעות מתוך 40".
5. שולחות עוד 39 הודעות קצרות. אם מופיע "נשלחו יותר מדי הודעות בדקה האחרונה", מחכות דקה וממשיכות. ההודעה שנדחתה לא נספרת.
6. שולחות הודעה 41. אמור להופיע "המכסה היומית שלך נגמרה" עם שעת החידוש.

## אם משהו נכשל

| מה כתוב | מה עושים |
|---|---|
| `secret is missing` | השם ב-GitHub לא מדויק. יוצרות שוב את ה-Secret שמוזכר |
| `Deploy failed` עם `code: 10000` או `9109` | הטוקן לא תקין או בלי הרשאה. בודקות את חלק ג, ושהשם בחלק ב הוא בדיוק `liftn-ai`. לא נותנות הרשאה רחבה יותר |
| `Deploy failed` עם קוד אחר | כותבות לי את הקוד |
| בדף הבדיקה: `GEMINI_TIMEOUT` | Gemini לא ענה תוך 20 שניות. מריצות שוב |
| בדף הבדיקה: `GEMINI_DOWN` | תקלה אצל Google, גם אחרי ניסיון נוסף. מריצות שוב בעוד דקה |
| בדף הבדיקה: `GEMINI_NETWORK` | החיבור בין ה-Worker ל-Google נכשל. מריצות שוב |
| בדף הבדיקה: `GARBLED` | שתי תשובות עם אותיות זרות. מריצות שוב |
| באתר: `GEMINI_NOT_VERIFIED` | חלק ד, פעולה 9 |
| באתר: `GEMINI_KEY` | המפתח לא תקין. יוצרות מפתח חדש, מעדכנות את ה-Secret ומריצות שוב את **Deploy AI Worker** |
| באתר: `GEMINI_LOCATION` או `GEMINI_BILLING` | עוצרות וכותבות לי. זה אחד מתנאי המעבר לגיבוי |
| באתר: `GEMINI_MODEL` | המודל לא זמין. כותבות לי |
| באתר: `HTTP 503` או `Worker exceeded resource limits` | חריגה ממגבלת העיבוד. כותבות לי |
| באתר: "אין חיבור לשירות", והאינטרנט עובד | בודקות שההעלאה הסתיימה ב-✓. אם כן, כותבות לי |

**אם הטוקן נחשף:** ב-**Account API tokens** מוחקות אותו מיד, יוצרות חדש ומעדכנות את ה-Secret.
**אם מפתח Gemini נחשף:** ב-**API keys** מוחקות אותו מיד, יוצרות חדש, מעדכנות את ה-Secret ומריצות שוב את **Deploy AI Worker**.

## להחלפת מודל

משנים רק את `GEMINI_MODEL` ב-[`worker/wrangler.jsonc`](../worker/wrangler.jsonc). קודם בודקים ב[דף המחירים](https://ai.google.dev/gemini-api/docs/pricing) שכתוב לידו **Free of charge** בעמודה **Free Tier**.
