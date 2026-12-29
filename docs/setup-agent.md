# הגדרה חד-פעמית: הסוכן

אחרי ההגדרה הזאת ממשיכות ל-[יומן Google](setup-calendar.md). בלעדיו הריצות נעצרות.

עושים לפי הסדר, פעולה אחת בכל פעם. שמות הכפתורים עשויים להיות מעט שונים במסך שלכן.

**המפתח והטוקן הם סודות.** לא מדביקים אותם בשיחה, במייל או בקובץ במאגר. המקום היחיד שלהם הוא GitHub Secrets.
אם מופיעה בקשה לכרטיס אשראי, עוצרים. שום שלב כאן לא דורש אותו.

בסוף יהיו שלושה Secrets חדשים: `AGENT_SERVICE_ACCOUNT`, `AGENT_TEST_USERS` ו-`CLAUDE_CODE_OAUTH_TOKEN`. ב-`FIREBASE_SERVICE_ACCOUNT` של ההעלאה לאתר לא נוגעות.

## חלק א: תפקיד מצומצם לסוכן

התפקיד מאפשר לקרוא ולכתוב נתונים, אבל לא למחוק ולא לשנות הגדרות.

1. פותחות את [Roles של liftn-app](https://console.cloud.google.com/iam-admin/roles?project=liftn-app).
2. לוחצות **Create role**.
3. ב-**Title** כותבות `LiftN agent`.
4. ב-**ID** כותבות `liftnAgent`.
5. לוחצות **Add permissions**.
6. בתיבת **Filter** (לא "Filter permissions by role") מדביקות `datastore.databases.get`, לוחצות Enter ומסמנות את השורה עם השם הזה בדיוק.
7. מנקות את הסינון, וחוזרות על פעולה 6 עבור כל אחת מאלה:
   - `datastore.entities.get`
   - `datastore.entities.list`
   - `datastore.entities.create`
   - `datastore.entities.update`
8. לוחצות **Add**. בודקות שיש בדיוק חמש הרשאות, ושאין `delete`.
9. לוחצות **Create**.

חמש ההרשאות אומתו ב-27.12.2026: שלוש הריצות ב-GitHub Actions עברו איתן.

## חלק ב: חשבון שירות נפרד לסוכן

1. פותחות את [Service Accounts](https://console.cloud.google.com/iam-admin/serviceaccounts?project=liftn-app).
2. לוחצות **Create service account**.
3. ב-**Service account name** כותבות בדיוק `liftn-agent`, ולוחצות **Create and continue**.
4. ב-**Select a role** מחפשות ובוחרות **LiftN agent**. זה התפקיד היחיד.
5. לוחצות **Continue** ואז **Done**.
6. ברשימה לוחצות על `liftn-agent`, ועוברות ללשונית **Keys**.
7. לוחצות **Add key**, אחר כך **Create new key**, בוחרות **JSON** ולוחצות **Create**. קובץ יורד למחשב.
8. פותחות את הקובץ בעורך טקסט, מסמנות הכול ומעתיקות, כולל `{` הראשון ו-`}` האחרון.
9. פותחות [Secret חדש](https://github.com/nitzanmelamed2-lab/liftn/settings/secrets/actions/new).
10. ב-**Name** כותבות `AGENT_SERVICE_ACCOUNT`, ב-**Secret** מדביקות, ולוחצות **Add secret**.
11. מוחקות את הקובץ מהמחשב, גם מסל המיחזור.

## חלק ג: חשבונות הבדיקה

חשבון אחד לכל מצב, כדי שאפשר יהיה לראות את שתי ההצעות.

1. פותחות את [Authentication, Users](https://console.firebase.google.com/project/liftn-app/authentication/users).
2. אם יש רק משתמשת בדיקה אחת: לוחצות **Add user**, וכותבות אימייל בדוי כמו `test2@example.com` וסיסמה ארוכה שלא בשימוש במקום אחר.
3. פותחות [Secret חדש](https://github.com/nitzanmelamed2-lab/liftn/settings/secrets/actions/new), וב-**Name** כותבות `AGENT_TEST_USERS`.
4. בטבלת המשתמשות מעתיקות את ה-**User UID** של הראשונה, ומדביקות ב-**Secret**. צריך את ה-UID, לא את האימייל.
5. יורדות שורה, ומדביקות את ה-UID של השנייה.
6. לוחצות **Add secret**. השורה הראשונה היא חשבון 1, והשנייה חשבון 2.

**ההרצה מחליפה את נתוני האימון של החשבון בנתוני בדיקה.** לכן רק חשבונות בדיקה נכנסים לרשימה.

## חלק ד: טוקן Claude

הטוקן מחבר את הסוכן למנוי Claude של אחת מכן. [הוא דורש מנוי בתשלום ותקף לשנה](https://code.claude.com/docs/en/authentication), והריצות נספרות במכסת המנוי.

1. פותחות חלון פקודות. ב-Windows: מחפשות `PowerShell` בתפריט התחל. ב-Mac: מחפשות `Terminal`.
2. מתקינות את Claude Code (אם הוא כבר מותקן, מדלגות). מדביקות את השורה המתאימה ולוחצות Enter.

   Windows:

   ```powershell
   irm https://claude.ai/install.ps1 | iex
   ```

   Mac:

   ```bash
   curl -fsSL https://claude.ai/install.sh | bash
   ```

3. סוגרות את החלון ופותחות חדש.
4. מריצות:

   ```bash
   claude setup-token
   ```

5. נפתח דפדפן. נכנסות עם החשבון שיש בו מנוי, ומאשרות.
6. חוזרות לחלון הפקודות. מופיע טוקן ארוך. מעתיקות את כולו, גם אם הוא נשבר לשתי שורות. הוא מוצג פעם אחת בלבד.
7. פותחות [Secret חדש](https://github.com/nitzanmelamed2-lab/liftn/settings/secrets/actions/new).
8. ב-**Name** כותבות `CLAUDE_CODE_OAUTH_TOKEN`, ב-**Secret** מדביקות, ולוחצות **Add secret**.
9. סוגרות את חלון הפקודות.

לא יוצרות Secret בשם `ANTHROPIC_API_KEY`. הוא גורר חיוב.

## חלק ה: כללי האבטחה

1. פותחות את `firestore.rules` **מה-PR**: לשונית **Files changed**, שלוש הנקודות ליד הקובץ, **View file**. לוחצות על סמל ההעתקה.
2. פותחות את [לשונית Rules](https://console.firebase.google.com/project/liftn-app/firestore/rules).
3. מוחקות את כל מה שכתוב שם, מדביקות ולוחצות **Publish**.

## חלק ו: מיזוג והרצה

1. ב-PR לוחצות **Merge pull request** ואז **Confirm merge**.
2. ב-[Actions](https://github.com/nitzanmelamed2-lab/liftn/actions) מחכות ל-✓ ירוק ליד **Deploy to Firebase Hosting**.
3. פותחות את [Agent proposal](https://github.com/nitzanmelamed2-lab/liftn/actions/workflows/agent-proposal.yml) ולוחצות **Run workflow**.
4. בוחרות `lock-test` וחשבון `1`, ולוחצות **Run workflow**. מחכות ל-✓.
5. **לא מריצות `good-week` או `missed-knee-pain` על חשבון `1`.** הן מחליפות את נתוני החשבון בנתוני דוגמה, ויש בו אימונים אמיתיים.
6. מריצות שוב: `missed-knee-pain` עם חשבון `2`. מחכות ל-✓.

## אם הריצה נכשלה (✗ אדום)

פותחות את הריצה, ובשלב **Run agent** מחפשות את `code`. היומן ציבורי, ולכן כתוב בו רק קוד.

| קוד | מה עושים |
|---|---|
| `secret is missing` | השם ב-GitHub לא מדויק. יוצרות שוב את ה-Secret שמוזכר |
| `not the complete liftn-agent key file` | הודבק מפתח חלקי או של חשבון אחר. חוזרות לחלק ב, פעולה 6 |
| `FIRESTORE_FAILED` | בודקות את חמש ההרשאות בחלק א. אם כולן שם, כותבות בשיחה את הקוד. לא מוסיפות תפקיד רחב יותר |
| `CLAUDE_LOGIN` | הטוקן לא תקין. חוזרות לחלק ד, פעולה 4 |
| `CLAUDE_LIMIT` | מכסת המנוי נגמרה. מנסות שוב מאוחר יותר |
| `BAD_TEST_USERS`, `DUPLICATE_TEST_USERS`, `UNKNOWN_ACCOUNT` | בודקות את הרשימה מחלק ג: UID אחד בכל שורה, בלי כפילות |
| `TOOLS_MISMATCH`, `SKILLS_MISMATCH`, `FORBIDDEN_TOOL`, `FILES_CHANGED` | בדיקת הנעילה עצרה את הריצה. לא ממשיכות, וכותבות בשיחה את הקוד |
| קוד אחר | מריצות פעם נוספת. אם חוזר, כותבות את הקוד בשיחה |

**אם המפתח נחשף:** בלשונית **Keys** מוחקות אותו מיד ויוצרות חדש.
**אם הטוקן נחשף:** מוחקות את ה-Secret ומבטלות את ההרשאה של Claude Code בהגדרות החשבון ב-claude.ai. המיקום המדויק של הביטול **[לאימות]**.
