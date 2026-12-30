#!/usr/bin/env node
// מחליף את Claude Code בבדיקות של run.js. MODE קובע מה הוא "עושה".
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

const [mode, argsFile] = process.env.FAKE_CLAUDE.split("|");
const args = process.argv.slice(2);
if (argsFile) writeFileSync(argsFile, JSON.stringify({ args, env: Object.keys(process.env) }));
const flag = args.indexOf("--allowedTools") + 1;
const mcp = args.slice(flag + 1).filter((a) => a.startsWith("mcp__"));
const say = (event) => console.log(JSON.stringify(event));
const use = (id, name, input) => say({ type: "assistant", message: { content: [{ type: "tool_use", id, name, input }] } });

say({ type: "system", subtype: "init", tools: ["Skill", ...mcp, ...(mode === "extra-tool" ? ["Bash"] : [])],
  skills: ["weekly-coach", ...(mode === "extra-skill" ? ["doctor"] : [])], mcp_servers: [{ name: "liftn" }] });
if (mode === "ok-slow") spawnSync("sleep", ["2"]);
if (mode === "hang") spawnSync("sleep", ["60"]);
if (mode !== "no-skill") {
  use("1", "Skill", { skill: "weekly-coach" });
  say({ type: "user", message: { content: [{ type: "tool_result", tool_use_id: "1" }] } });
}
// "work": עובד מול שרת ה-MCP האמיתי, כמו שהסוכן היה עובד: מציע את התוכנית כמו שהיא, או מבצע את מה שאושר.
if (mode === "work") await work();
async function work() {
  const { Client } = await import("@modelcontextprotocol/sdk/client/index.js");
  const { StdioClientTransport } = await import("@modelcontextprotocol/sdk/client/stdio.js");
  const { liftn } = JSON.parse(readFileSync(args[args.indexOf("--mcp-config") + 1], "utf8")).mcpServers;
  const client = new Client({ name: "fake", version: "1" });
  await client.connect(new StdioClientTransport({ ...liftn, env: { PATH: process.env.PATH, ...liftn.env } }));
  const call = async (name, input = {}) => { use(name, `mcp__liftn__${name}`, input); return JSON.parse((await client.callTool({ name, arguments: input })).content[0].text); };
  await call("get_coach_memory");
  const alternatives = [{ option: "לדחות את השבוע", whyNot: "יש זמן פנוי" }];
  if (liftn.env.LIFTN_RUN_TYPE === "execute") await call("apply_approved_proposal", { proposalId: (await call("get_approved_proposal")).proposalId });
  else {
    const { plan, weekToPlan } = await call("get_training_data", { weeksBack: 4 });
    const date = (weekday) => new Date(Date.parse(weekToPlan.from) + weekday * 864e5).toISOString().slice(0, 10);
    await call("save_proposal", { summary: "שבוע כמו בתוכנית.", reason: "אין עדיין מספיק נתונים לשינוי.", alternatives, sessions: plan.sessions.map((s) => ({
      sessionId: s.sessionId, date: date(s.weekday), start: "18:00", minutes: s.minutes, exercises: s.exercises.map(({ exerciseId, sets, reps, weightKg }) => ({ exerciseId, sets, reps, weightKg })) })) });
  }
  await call("write_run_log", { checked: ["התוכנית"], alternatives, choice: "שבוע רגיל", reason: "אין שינוי" });
  await client.close();
}
if (mode === "bash") use("2", "Bash", { command: "id" });
if (mode === "edit-file") writeFileSync(".claude/skills/weekly-coach/SKILL.md", "changed");
if (mode === "max-turns") say({ type: "result", subtype: "error_max_turns", is_error: true });
else if (mode === "login") say({ type: "result", subtype: "success", is_error: true, api_error_status: 401 });
else say({ type: "result", subtype: "success", is_error: false, result: "someone@example.com weighs 61 kg sk-ant-secret" });
