// בדיקות ל-run.js עם Claude מזויף: העצירות, והיומן הציבורי (SAF-12, SAF-13, SKL-02).
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { Firestore } from "@google-cloud/firestore";
import { ALLOWED_TOOLS } from "../run.js";

const path = (name) => fileURLToPath(new URL(name, import.meta.url));
const projectId = "demo-run-test";
const PUBLIC_LINE = /^\{"runId":"[0-9a-f-]{36}","task":("[a-z-]+"|null),"status":"(ok|failed)","code":("[A-Z_]+"|null),"seconds":\d+\}\n$/;

function run(mode, { task = "lock-test", env = {} } = {}) {
  return new Promise((resolve) => {
    execFile(process.execPath, [path("../run.js"), task, "1"], {
      env: {
        PATH: process.env.PATH, FIRESTORE_EMULATOR_HOST: process.env.FIRESTORE_EMULATOR_HOST,
        GOOGLE_CLOUD_PROJECT: projectId, AGENT_TEST_USERS: "dana", CLAUDE_BIN: path("fake-claude.js"),
        // הסביבה של Claude סגורה, ולכן ההוראות למזויף עוברות רק במצב פיתוח.
        LIFTN_LOCAL_LOGIN: "1", FAKE_CLAUDE: mode, ...env,
      },
    }, (error, stdout, stderr) => {
      // כל הפלט הוא שורה אחת במבנה קבוע: אין בו מקום לאימייל, סוד או נתוני גוף.
      assert.match(stdout, PUBLIC_LINE);
      assert.equal(stderr, "");
      const line = JSON.parse(stdout);
      assert.equal(error?.code ?? 0, line.status === "ok" ? 0 : 1);
      resolve(line);
    });
  });
}

const CASES = {
  "ok": null, "extra-tool": "TOOLS_MISMATCH", "extra-skill": "SKILLS_MISMATCH", "bash": "FORBIDDEN_TOOL",
  "edit-file": "FILES_CHANGED", "max-turns": "STEP_LIMIT", "login": "CLAUDE_LOGIN",
};
for (const [mode, code] of Object.entries(CASES)) {
  test(`L1/L2: ${mode} נותן ${code ?? "הצלחה"}`, async () => assert.equal((await run(mode)).code, code));
}

test("AGT-06: ריצה שחורגת מהזמן נעצרת", async () => {
  assert.equal((await run("hang", { env: { LIFTN_MAX_MINUTES: "0.02" } })).code, "TIME_LIMIT");
});

test("SAF-12 ו-AGT-10: מפתח API או משתמש לא מוכר עוצרים לפני הריצה", async () => {
  assert.equal((await run("ok", { env: { ANTHROPIC_API_KEY: "x" } })).code, "API_KEY_IS_SET");
  assert.equal((await run("ok", { env: { AGENT_TEST_USERS: "" } })).code, "NO_TEST_USERS");
  assert.equal((await run("ok", { task: "someone@example.com" })).code, "UNKNOWN_TASK");
});

test("SKL-02: ריצה בלי הסקיל נכשלת. גם ריצה שרק טוענת שהצליחה", async () => {
  assert.equal((await run("no-skill", { task: "good-week" })).code, "SKILL_NOT_LOADED");
  assert.equal((await run("ok", { task: "good-week" })).code, "NO_OUTPUT");
  const runs = await new Firestore({ projectId }).collection("users/dana/agentRuns").get();
  assert.ok(runs.docs.every((d) => d.data().status === "failed"));
});

test("ב-GitHub עוברת ל-Claude רק סביבה סגורה, בלי המפתח של Firestore", async () => {
  const file = join(mkdtempSync(join(tmpdir(), "fake-")), "args.json");
  await run(`ok|${file}`);
  const { args } = JSON.parse(readFileSync(file));
  const after = (name) => args[args.indexOf(name) + 1];
  assert.equal(after("--tools"), "Skill");
  assert.equal(after("--permission-mode"), "dontAsk");
  assert.ok(args.includes("--strict-mcp-config"));
  assert.ok(!args.some((a) => /dangerously|bypass/.test(a)));
  assert.equal(ALLOWED_TOOLS.length, 8);

  const { claudeEnv } = await import("../run.js");
  Object.assign(process.env, { GITHUB_ACTIONS: "true", LIFTN_LOCAL_LOGIN: "1", GOOGLE_APPLICATION_CREDENTIALS: "/key",
    AGENT_SERVICE_ACCOUNT: "x", CLAUDE_CODE_OAUTH_TOKEN: "tok\nen " });
  const env = claudeEnv("/home/x");
  assert.equal(env.CLAUDE_CODE_OAUTH_TOKEN, "token");
  assert.ok(!Object.keys(env).some((name) => /^(GOOGLE|AGENT|GITHUB|LIFTN)/.test(name)));
});
