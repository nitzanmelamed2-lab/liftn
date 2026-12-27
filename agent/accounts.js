// AGT-10: איזה משתמש ואיזה יומן שייכים לריצה. נקבע כאן, ולא על ידי הסוכן.
// AGENT_TEST_USERS: מזהי המשתמשים (User UID) של חשבונות הבדיקה, אחד בכל שורה.
export function resolveAccount(testUsers, account) {
  const uids = (testUsers ?? "").split(/[\s,]+/).filter(Boolean);
  if (uids.length === 0) throw new Error("NO_TEST_USERS");
  if (uids.some((uid) => !/^[A-Za-z0-9_-]{1,128}$/.test(uid))) throw new Error("BAD_TEST_USERS");
  // כל משתמש מקבל יומן משלו. משתמש שמופיע פעמיים היה מקבל שני יומנים.
  if (new Set(uids).size !== uids.length) throw new Error("DUPLICATE_TEST_USERS");
  const uid = /^[1-9]$/.test(account ?? "") ? uids[Number(account) - 1] : undefined;
  if (!uid) throw new Error("UNKNOWN_ACCOUNT");
  // בשלב הזה היומן הוא מסמך של נתוני בדיקה. יומן Google יחליף אותו.
  return { uid, calendarId: `test-calendar-${account}` };
}
