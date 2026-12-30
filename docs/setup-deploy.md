# הגדרה חד-פעמית: העלאה אוטומטית לאתר

עושים לפי הסדר, פעולה אחת בכל פעם. שמות הכפתורים עשויים להיות מעט שונים במסך שלכן.

**המפתח הוא סוד.** לא מדביקים אותו בשיחה, במייל או בקובץ במאגר. המקום היחיד שלו הוא GitHub Secrets.
אם מופיעה בקשה לכרטיס אשראי, עוצרים. שום שלב כאן לא דורש אותו.

## חלק א: משתמש טכני שמותר לו רק להעלות את האתר

1. פותחים את [Service Accounts של liftn-app](https://console.cloud.google.com/iam-admin/serviceaccounts?project=liftn-app), עם חשבון Google שבו נוצר הפרויקט.
2. לוחצות **Create service account**.
3. ב-**Service account name** כותבות `github-hosting`, ולוחצות **Create and continue**.
4. ב-**Select a role** מחפשות ובוחרות **Firebase Hosting Admin**.
5. לוחצות **Add another role** ובוחרות **API Keys Viewer**.
6. לוחצות שוב **Add another role** ובוחרות **Service Usage Consumer**.
7. בודקות שיש בדיוק שלושה תפקידים, ולוחצות **Continue** ואז **Done**.

לא משתמשות במפתח שב-Firebase, תחת Project settings, Service accounts. הוא נותן גישה לכל הנתונים.

## חלק ב: יצירת המפתח

1. ברשימה לוחצות על `github-hosting`.
2. עוברות ללשונית **Keys**.
3. לוחצות **Add key**, ואז **Create new key**.
4. בוחרות **JSON** ולוחצות **Create**. קובץ יורד למחשב.

## חלק ג: שמירת המפתח ב-GitHub

1. פותחות את הקובץ שירד בעורך טקסט (Notepad או TextEdit).
2. מסמנות הכול (Ctrl+A, ב-Mac: Cmd+A) ומעתיקות. חשוב להעתיק גם את `{` הראשון ואת `}` האחרון.
3. פותחות את [דף ה-Secret החדש](https://github.com/nitzanmelamed2-lab/liftn/settings/secrets/actions/new).
4. ב-**Name** כותבות בדיוק `FIREBASE_SERVICE_ACCOUNT`.
5. ב-**Secret** מדביקות, ולוחצות **Add secret**.
6. מוחקות את הקובץ מהמחשב, גם מסל המיחזור.

## חלק ד: פרסום כללי האבטחה

ההעלאה האוטומטית מעלה רק את האתר. את הכללים מפרסמות ידנית, **בכל פעם ש-`firestore.rules` משתנה**.

**הדרך הקצרה:** ב-PR ששינה את הכללים כתובה פקודה אחת ל-[Cloud Shell](https://shell.cloud.google.com/?project=liftn-app). היא מריצה את `tools/publish-rules.sh`, שמפרסם רק את הקובץ הזה.

**ביד, אם הפקודה לא עובדת:**

1. פותחות את [`firestore.rules`](../firestore.rules) ב-GitHub ולוחצות על סמל ההעתקה.
2. פותחות את [לשונית Rules](https://console.firebase.google.com/project/liftn-app/firestore/rules).
3. מוחקות את כל מה שכתוב שם, מדביקות ולוחצות **Publish**.

## חלק ה: משתמשת בדיקה

1. פותחות את [Authentication, Users](https://console.firebase.google.com/project/liftn-app/authentication/users).
2. לוחצות **Add user**.
3. כותבות אימייל בדוי, למשל `test1@example.com`, וסיסמה ארוכה שלא בשימוש במקום אחר. לא מפרסמות אותה.

## חלק ו: מיזוג

1. פותחות את ה-PR, לוחצות **Merge pull request** ואז **Confirm merge**.
2. פותחות את [Actions](https://github.com/nitzanmelamed2-lab/liftn/actions) ומחכות ל-✓ ירוק ליד הריצה.
3. פותחות את <https://liftn-app.web.app/check/>.

## אם הריצה נכשלה (✗ אדום)

| מה כתוב | מה עושים |
|---|---|
| `secret is missing` | השם ב-GitHub לא מדויק. חוזרות לחלק ג |
| `not a complete liftn-app key file` | ההעתקה לא מלאה. חוזרות לחלק ג עם הקובץ, או יוצרות מפתח חדש בחלק ב ומוחקות את הישן |
| `missing the following required permissions` | חסר תפקיד. בודקות את שלושת התפקידים מחלק א |
| `there is no Hosting site` | פותחות [Hosting](https://console.firebase.google.com/project/liftn-app/hosting) ולוחצות **Get started** עד הסוף. לא צריך להריץ את הפקודות שמוצגות |

אחרי התיקון: ב-Actions פותחות את הריצה ולוחצות **Re-run jobs**.

**אם המפתח נחשף:** בלשונית **Keys** מוחקות אותו מיד, ויוצרות חדש.
