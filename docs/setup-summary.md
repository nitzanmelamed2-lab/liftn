# סיכום השבוע: פרסום, הפעלה ותקלות

אין כאן Secrets חדשים. הסיכום משתמש ב-`AGENT_SERVICE_ACCOUNT` וב-`AGENT_TEST_USERS` מ-[הגדרת הסוכן](setup-agent.md).

## חלק א: פעם אחת, לפני המיזוג

`firestore.rules` השתנה. מפרסמות אותו **לפני** המיזוג, אחרת הסיכום לא ייטען ומחיקת חשבון תיכשל.

1. ב-PR פותחות את הלשונית **Files changed**.
2. ליד `firestore.rules` לוחצות על שלוש הנקודות, ואז **View file**.
3. לוחצות על סמל ההעתקה.
4. פותחות את [לשונית Rules](https://console.firebase.google.com/project/liftn-app/firestore/rules).
5. מוחקות את כל מה שכתוב שם, מדביקות ולוחצות **Publish**.

## חלק ב: הפעלה ידנית

**לפני שמפעילות:** ההפעלה מחליפה את הכרטיס של אותו שבוע, ו"עודכן אוטומטית" הופך ל"עודכן בהפעלה ידנית". אם צריך הוכחה לריצה האוטומטית, קודם מצלמות את הכרטיס.

1. פותחות את [Weekly summary](https://github.com/nitzanmelamed2-lab/liftn/actions/workflows/weekly-summary.yml).
2. לוחצות **Run workflow**, ושוב **Run workflow** בחלון שנפתח.
3. מחכות ל-✓ ירוק.
4. נכנסות לאפליקציה עם חשבון בדיקה. במסך "היום" מופיע הכרטיס, וכתוב בו "עודכן בהפעלה ידנית".

ההפעלה מסכמת תמיד את השבוע האחרון שהסתיים, ראשון עד שבת, לכל חשבונות הבדיקה.

## חלק ג: בדיקה ביום ראשון

הריצות מתוזמנות ל-05:43 ול-09:17, ועלולות להתעכב.

1. פותחות את [Weekly summary](https://github.com/nitzanmelamed2-lab/liftn/actions/workflows/weekly-summary.yml). ליד ריצה אוטומטית כתוב **Scheduled**.
2. באפליקציה כתוב בכרטיס "עודכן אוטומטית".

**לא הייתה ריצה עד הצהריים?** מפעילות ידנית לפי חלק ב, עד שבת. אחר כך השבוע הזה כבר לא יסוכם.

## אם הריצה נכשלה (✗ אדום)

פותחות את הריצה, ובשלב **Save weekly summary** מחפשות את `code`. היומן ציבורי, ולכן כתוב בו רק קוד.

| קוד | מה עושים |
|---|---|
| `secret is missing`, `not the complete liftn-agent key file` | לפי הטבלה ב-[הגדרת הסוכן](setup-agent.md) |
| `NO_TEST_USERS`, `BAD_TEST_USERS`, `DUPLICATE_TEST_USERS` | בודקות את `AGENT_TEST_USERS`: מזהה אחד בכל שורה, בלי כפילות |
| `SUMMARY_FAILED` | לפחות חשבון אחד לא סוכם. מריצות שוב. אם זה חוזר, כותבות את הקוד בשיחה |
