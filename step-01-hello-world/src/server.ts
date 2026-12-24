import { McpServer } from "@modelcontextprotocol/server";
import * as z from "zod";

// Both tools only read, and neither reaches outside this server.
const annotations = { readOnlyHint: true, openWorldHint: false };

// The handler calls this for every request, so no request ever shares a server
// with another one.
export function createServer(): McpServer {
  const server = new McpServer({ name: "learn-mcp-step-01", version: "1.0.0" });

  server.registerTool(
    "greet",
    {
      title: "Greet someone",
      description:
        "Return a friendly greeting for a person. Use it when the user asks to greet, welcome or say hello to someone by name.",
      inputSchema: z.object({
        name: z.string().trim().min(1).max(100).describe("Name of the person to greet, for example 'Ayesha'"),
      }),
      outputSchema: z.object({ greeting: z.string() }),
      annotations,
    },
    async ({ name }) => {
      const greeting = `Hello, ${name}! Welcome to Stockroom.`;
      return { content: [{ type: "text", text: greeting }], structuredContent: { greeting } };
    },
  );

  server.registerTool(
    "get_time",
    {
      title: "Get the current time",
      description:
        "Return the current date and time in a given timezone. Use it when the user asks what time or date it is, here or in a particular city or country. Without a timezone it answers in UTC.",
      inputSchema: z.object({
        timezone: z
          .string()
          .max(64)
          .default("UTC")
          .describe("IANA timezone name such as 'Asia/Karachi' or 'Europe/London', not a city name or abbreviation"),
      }),
      outputSchema: z.object({ timezone: z.string(), time: z.string() }),
      annotations,
    },
    async ({ timezone }) => {
      let formatter: Intl.DateTimeFormat;
      try {
        formatter = new Intl.DateTimeFormat("en-GB", {
          timeZone: timezone,
          dateStyle: "full",
          timeStyle: "long",
        });
      } catch {
        // Intl throws on an unknown zone. Say how to fix it so the model can retry.
        return {
          content: [
            { type: "text", text: `Unknown timezone "${timezone}". Use an IANA name such as "Asia/Karachi".` },
          ],
          isError: true,
        };
      }
      const time = formatter.format(new Date());
      return {
        content: [{ type: "text", text: `${time} (${timezone})` }],
        structuredContent: { timezone, time },
      };
    },
  );

  return server;
}
