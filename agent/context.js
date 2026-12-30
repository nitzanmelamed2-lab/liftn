// מה ששייך לריצה אחת: משתמש, יומן, שבוע והצעה. מגיע מהסביבה, ולא מהסוכן.
import { Firestore } from "@google-cloud/firestore";
import { resolveAccount } from "./accounts.js";
import { todayInIsrael, weekToPlan } from "../app/agent/dates.js";

export async function createContext(env = process.env) {
  const { LIFTN_RUN_ID: runId, LIFTN_RUN_TYPE: runType, LIFTN_PROPOSAL_ID: proposalId } = env;
  if (!runId || !["proposal", "execute"].includes(runType)) throw new Error("BAD_RUN");
  const db = new Firestore({ projectId: env.GOOGLE_CLOUD_PROJECT });
  const account = resolveAccount(env.AGENT_TEST_USERS, env.AGENT_CALENDARS, env.LIFTN_ACCOUNT);
  const today = todayInIsrael();
  let week = weekToPlan(today);
  if (runType === "execute") {
    // ריצת ביצוע עוסקת בהצעה אחת, ובשבוע שלה.
    const proposal = proposalId
      && (await db.collection("users").doc(account.uid).collection("proposals").doc(proposalId).get()).data();
    if (!proposal) throw new Error("BAD_RUN");
    week = { from: proposal.weekFrom, to: proposal.weekTo };
  }
  return { db, ...account, runId, runType, proposalId, today, week };
}
