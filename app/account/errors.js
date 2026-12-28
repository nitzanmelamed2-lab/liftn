// הודעות שגיאה של חשבון. אף הודעה לא אומרת אם אימייל מסוים רשום.
const CONNECTION = "אין חיבור לאינטרנט. כדאי לבדוק את החיבור ולנסות שוב.";
const TOO_MANY = "היו יותר מדי ניסיונות. כדאי לחכות כמה דקות ולנסות שוב.";
const general = (code) => (code === "auth/network-request-failed" ? CONNECTION : code === "auth/too-many-requests" ? TOO_MANY : null);

const WRONG_LOGIN = ["auth/invalid-credential", "auth/invalid-login-credentials", "auth/user-not-found", "auth/wrong-password", "auth/user-disabled", "auth/invalid-email", "auth/missing-password"];
export const loginError = ({ code }) => general(code)
  ?? (WRONG_LOGIN.includes(code) ? "האימייל או הסיסמה לא נכונים. אפשר לבדוק ולנסות שוב, או לאפס את הסיסמה." : "הכניסה לא הצליחה. אפשר לנסות שוב בעוד רגע.");

export const signupError = ({ code }) => general(code)
  ?? (["auth/weak-password", "auth/password-does-not-meet-requirements"].includes(code)
    ? "הסיסמה קלה מדי לניחוש. כדאי לבחור סיסמה ארוכה יותר."
    : "לא הצלחנו ליצור חשבון עם הפרטים האלה. אם כבר יש לך חשבון, אפשר להיכנס או לאפס סיסמה.");

// null: מציגים את אותה הודעה כמו בהצלחה
export const resetError = ({ code }) => general(code) ?? (["auth/user-not-found", "auth/user-disabled"].includes(code) ? null : "השליחה לא הצליחה. אפשר לנסות שוב בעוד רגע.");

export const passwordError = ({ code }) => general(code) ?? "הסיסמה לא נכונה. אפשר לנסות שוב.";
