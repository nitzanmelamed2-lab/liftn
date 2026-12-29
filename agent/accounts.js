// AGT-10: איזה משתמש ואיזה יומן שייכים לריצה. נקבע כאן, ולא על ידי הסוכן.
// AGENT_TEST_USERS: מזהי המשתמשים (User UID), אחד בכל שורה.
// AGENT_CALENDARS: מזהי יומני Google, באותו סדר. השורה הראשונה שייכת לחשבון 1.
const lines = (text) => (text ?? "").split(/[\s,]+/).filter(Boolean);

export function testUserIds(testUsers) {
  const uids = lines(testUsers);
  if (uids.length === 0) throw new Error("NO_TEST_USERS");
  if (uids.some((uid) => !/^[A-Za-z0-9_-]{1,128}$/.test(uid))) throw new Error("BAD_TEST_USERS");
  if (new Set(uids).size !== uids.length) throw new Error("DUPLICATE_TEST_USERS");
  return uids;
}

export function resolveAccount(testUsers, calendars, account) {
  const uids = testUserIds(testUsers);
  const calendarIds = lines(calendars);
  if (calendarIds.length === 0) throw new Error("NO_CALENDARS");
  // רק יומן שנוצר במיוחד. היומן הראשי של חשבון Google הוא כתובת אימייל רגילה, ולכן נדחה.
  if (calendarIds.some((id) => !/^[A-Za-z0-9._-]+@group\.calendar\.google\.com$/.test(id))) throw new Error("BAD_CALENDARS");
  if (new Set(calendarIds).size !== calendarIds.length) throw new Error("DUPLICATE_CALENDARS");
  if (calendarIds.length !== uids.length) throw new Error("CALENDARS_DONT_MATCH_USERS");

  const index = /^[1-9]$/.test(account ?? "") ? Number(account) - 1 : -1;
  if (!uids[index]) throw new Error("UNKNOWN_ACCOUNT");
  return { uid: uids[index], calendarId: calendarIds[index] };
}
