import { initializeApp } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js";
import { connectAuthEmulator, getAuth } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js";
import { connectFirestoreEmulator, getFirestore } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore-lite.js";
import { firebaseConfig } from "./firebase-config.js";

// במחשב מקומי עובדים תמיד מול האמולטור, ואף פעם לא מול הפרויקט האמיתי.
const local = ["localhost", "127.0.0.1"].includes(location.hostname);

const app = initializeApp(local ? { ...firebaseConfig, projectId: "demo-liftn" } : firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);
auth.languageCode = "he"; // מייל האיפוס בעברית

if (local) {
  connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
  connectFirestoreEmulator(db, "127.0.0.1", 8080);
}
