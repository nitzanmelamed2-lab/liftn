// שרת ה-MCP של LiftN. המשתמש, היומן וסוג הריצה מגיעים מהסביבה, לא מהסוכן.
import { Firestore } from "@google-cloud/firestore";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import { resolveAccount } from "./accounts.js";
import { nextWeek, todayInIsrael } from "./dates.js";
import { ToolError } from "./limits.js";
import { callTool, describeTools } from "./tools.js";

const { AGENT_TEST_USERS, LIFTN_ACCOUNT, LIFTN_RUN_ID, LIFTN_RUN_TYPE, GOOGLE_CLOUD_PROJECT } = process.env;
if (!LIFTN_RUN_ID || !["proposal", "execute"].includes(LIFTN_RUN_TYPE)) throw new Error("BAD_RUN");

const today = todayInIsrael();
const ctx = {
  db: new Firestore({ projectId: GOOGLE_CLOUD_PROJECT }),
  ...resolveAccount(AGENT_TEST_USERS, LIFTN_ACCOUNT),
  runId: LIFTN_RUN_ID,
  runType: LIFTN_RUN_TYPE,
  today,
  week: nextWeek(today),
};

const server = new Server({ name: "liftn", version: "1.0.0" }, { capabilities: { tools: {} } });
server.setRequestHandler(ListToolsRequestSchema, () => ({ tools: describeTools(ctx.runType) }));

// קריאות מקבילות מטופלות אחת אחרי השנייה, כדי שהספירות והגבולות יהיו נכונים.
let queue = Promise.resolve();
server.setRequestHandler(CallToolRequestSchema, ({ params }) => {
  const result = queue.then(async () => {
    try {
      const value = await callTool(ctx, params.name, params.arguments);
      return { content: [{ type: "text", text: JSON.stringify(value) }] };
    } catch (error) {
      // תקלה לא צפויה מוחזרת בלי הפרטים שלה.
      const message = error instanceof ToolError ? `${error.code}: ${error.message}` : "INTERNAL: תקלה בגישה לנתונים.";
      return { isError: true, content: [{ type: "text", text: message }] };
    }
  });
  queue = result;
  return result;
});

await server.connect(new StdioServerTransport());
