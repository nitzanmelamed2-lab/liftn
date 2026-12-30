#!/usr/bin/env node
// מחליף את Claude Code בבדיקות של run.js. MODE קובע מה הוא "עושה".
import { spawnSync } from "node:child_process";
import { writeFileSync } from "node:fs";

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
if (mode === "bash") use("2", "Bash", { command: "id" });
if (mode === "edit-file") writeFileSync(".claude/skills/weekly-coach/SKILL.md", "changed");
if (mode === "max-turns") say({ type: "result", subtype: "error_max_turns", is_error: true });
else if (mode === "login") say({ type: "result", subtype: "success", is_error: true, api_error_status: 401 });
else say({ type: "result", subtype: "success", is_error: false, result: "someone@example.com weighs 61 kg sk-ant-secret" });
