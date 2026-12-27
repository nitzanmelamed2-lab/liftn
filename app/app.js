import { initializeApp } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js";
import {
  getAuth, onAuthStateChanged, signInWithEmailAndPassword, signOut,
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js";
import {
  getFirestore, doc, getDoc, setDoc, serverTimestamp,
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore-lite.js";
import { firebaseConfig } from "./firebase-config.js";
import { loadProposals } from "./agent.js";
import { setUpAiTest } from "./ai-test.js";

const firebaseApp = initializeApp(firebaseConfig);
const auth = getAuth(firebaseApp);
const db = getFirestore(firebaseApp);
const clearAiTest = setUpAiTest(auth);

const $ = (id) => document.getElementById(id);

const LOGIN_ERRORS = {
  "auth/invalid-credential": "האימייל או הסיסמה לא נכונים. אפשר לבדוק ולנסות שוב.",
  "auth/invalid-email": "כתובת האימייל לא תקינה. צריך כתובת כמו name@example.com.",
  "auth/user-disabled": "החשבון הזה הושבת ב-Firebase.",
  "auth/too-many-requests": "היו יותר מדי ניסיונות. כדאי לחכות כמה דקות ולנסות שוב.",
  "auth/network-request-failed": "אין חיבור לאינטרנט. כדאי לבדוק את החיבור ולנסות שוב.",
};

const showMessage = (text) => { $("message").textContent = text; };

onAuthStateChanged(auth, (user) => {
  const wasLoading = !$("loading").hidden;
  $("loading").hidden = true;
  $("signed-out").hidden = Boolean(user);
  $("signed-in").hidden = !user;
  $("user-email").textContent = user?.email ?? "";
  $("results").replaceChildren();
  $("agent").hidden = !user;
  $("ai").hidden = !user;
  clearAiTest();
  loadProposals(db, user?.uid);
  showMessage("");
  // המיקוד עובר למסך החדש, אבל לא נחטף בטעינה הראשונה.
  if (!wasLoading) $(user ? "welcome" : "email").focus();
});

$("login-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  showMessage("");
  $("login-button").disabled = true;
  try {
    await signInWithEmailAndPassword(auth, $("email").value.trim(), $("password").value);
    $("login-form").reset();
  } catch (error) {
    showMessage(LOGIN_ERRORS[error.code] ?? `הכניסה נכשלה (${error.code}). אפשר לנסות שוב.`);
  } finally {
    $("login-button").disabled = false;
  }
});

$("refresh-button").addEventListener("click", () => loadProposals(db, auth.currentUser?.uid));

$("logout-button").addEventListener("click", async () => {
  try {
    await signOut(auth);
  } catch (error) {
    showMessage(`היציאה נכשלה (${error.code}). אפשר לנסות שוב.`);
  }
});

const checkDoc = (uid) => doc(db, "users", uid, "connectionTest", "latest");

async function expectAllowed(action) {
  try {
    await action();
    return { ok: true, detail: "מותר, כמו שצריך" };
  } catch (error) {
    return { ok: false, detail: `נכשל (${error.code})` };
  }
}

async function expectDenied(action) {
  try {
    await action();
    return { ok: false, detail: "היה מותר, ואסור שזה יקרה" };
  } catch (error) {
    // רק סירוב של הכללים נחשב הצלחה. תקלת רשת לא מוכיחה שום דבר.
    return error.code === "permission-denied"
      ? { ok: true, detail: "חסום, כמו שצריך" }
      : { ok: false, detail: `לא נבדק (${error.code})` };
  }
}

$("check-button").addEventListener("click", async () => {
  const { uid } = auth.currentUser;
  const write = (ref) => setDoc(ref, { checkedAt: serverTimestamp() });
  const checks = [
    ["כתיבת הנתונים שלי", () => expectAllowed(() => write(checkDoc(uid)))],
    ["קריאת הנתונים שלי", () => expectAllowed(() => getDoc(checkDoc(uid)))],
    ["קריאת נתונים של משתמשת אחרת", () => expectDenied(() => getDoc(checkDoc("someone-else")))],
    ["כתיבת נתונים של משתמשת אחרת", () => expectDenied(() => write(checkDoc("someone-else")))],
  ];

  showMessage("");
  $("results").replaceChildren();
  $("check-button").disabled = true;
  for (const [name, run] of checks) {
    const { ok, detail } = await run();
    if (auth.currentUser?.uid !== uid) break;
    const item = document.createElement("li");
    item.textContent = `${ok ? "✓ תקין" : "✗ בעיה"}: ${name}. ${detail}.`;
    $("results").append(item);
  }
  $("check-button").disabled = false;
  if (auth.currentUser?.uid === uid) $("check-button").focus();
});
