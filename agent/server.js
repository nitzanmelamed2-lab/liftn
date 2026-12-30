// שרת ה-MCP של LiftN. המשתמש, היומן וסוג הריצה מגיעים מהסביבה, לא מהסוכן.
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import { createContext } from "./context.js";
import { ToolError } from "../app/agent/limits.js";
import { callTool, describeTools } from "./tools.js";

const ctx = await createContext();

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
