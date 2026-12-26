import { exports } from "cloudflare:workers";
import { expect, it } from "vitest";

// One tools/call request in the 2026-07-28 style: there is no handshake, so each
// request carries its own protocol version and client details.
async function greet(id: number, name: string) {
  const response = await exports.default.fetch("http://localhost/mcp", {
    method: "POST",
    headers: {
      // A real client always sends Host; a request built in a test does not.
      Host: "localhost",
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      "MCP-Protocol-Version": "2026-07-28",
      "Mcp-Method": "tools/call",
      "Mcp-Name": "greet",
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id,
      method: "tools/call",
      params: {
        name: "greet",
        arguments: { name },
        _meta: {
          "io.modelcontextprotocol/protocolVersion": "2026-07-28",
          "io.modelcontextprotocol/clientInfo": { name: "test", version: "1.0.0" },
          "io.modelcontextprotocol/clientCapabilities": {},
        },
      },
    }),
  });
  expect(response.status).toBe(200);

  // The reply is either plain JSON or one server-sent event with a "data:" line.
  const text = await response.text();
  const json = text.startsWith("{") ? text : text.split("\n").find((line) => line.startsWith("data: "))!.slice(6);
  return JSON.parse(json) as { id: number; result: { structuredContent: { greeting: string } } };
}

it("gives each of 20 concurrent greet calls its own name", async () => {
  const names = Array.from({ length: 20 }, (_, i) => `User-${i}`);
  const replies = await Promise.all(names.map((name, i) => greet(i, name)));

  replies.forEach((reply, i) => {
    expect(reply.id).toBe(i);
    expect(reply.result.structuredContent.greeting).toBe(`Hello, ${names[i]}! Welcome to Stockroom.`);
  });
});
