import { exports } from "cloudflare:workers";
import { expect, it } from "vitest";

type ToolResult = { content: { text: string }[]; isError?: boolean };

// One tools/call request in the 2026-07-28 style: there is no handshake, so each
// request carries its own protocol version and client details.
async function call(name: string, args: Record<string, unknown>): Promise<ToolResult> {
  const response = await exports.default.fetch("http://localhost/mcp", {
    method: "POST",
    headers: {
      // A real client always sends Host; a request built in a test does not.
      Host: "localhost",
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      "MCP-Protocol-Version": "2026-07-28",
      "Mcp-Method": "tools/call",
      "Mcp-Name": name,
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: {
        name,
        arguments: args,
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
  const body = await response.text();
  const json = body.startsWith("{") ? body : body.split("\n").find((line) => line.startsWith("data: "))!.slice(6);
  return (JSON.parse(json) as { result: ToolResult }).result;
}

const read = (result: ToolResult) => JSON.parse(result.content[0]!.text);

// The tests use a simulated KV on this computer, never the real namespace.
it("creates, lists, reads and deletes notes", async () => {
  await call("create_note", { title: "First", body: "Older note" });
  // IDs are ordered by the millisecond, so make sure the two differ.
  await new Promise((resolve) => setTimeout(resolve, 5));
  await call("create_note", { title: "Second", body: "Wants a price list on Friday", tag: "follow_up" });

  const firstPage = read(await call("list_notes", { limit: 1 }));
  expect(firstPage.notes).toMatchObject([{ title: "Second", tag: "follow_up" }]);
  expect(firstPage.notes[0].body).toBeUndefined();

  const secondPage = read(await call("list_notes", { limit: 1, cursor: firstPage.nextCursor }));
  expect(secondPage.notes).toMatchObject([{ title: "First", tag: "general" }]);

  const { id } = firstPage.notes[0];
  expect(read(await call("get_note", { id })).body).toBe("Wants a price list on Friday");

  expect((await call("delete_note", { id })).isError).toBeUndefined();
  expect((await call("get_note", { id })).isError).toBe(true);
  expect((await call("delete_note", { id })).isError).toBe(true);
});

it("refuses input that breaks the schema", async () => {
  expect((await call("create_note", { title: "", body: "x" })).isError).toBe(true);
  expect((await call("create_note", { title: "x", body: "x", tag: "urgent" })).isError).toBe(true);
  expect((await call("get_note", { id: "Second" })).isError).toBe(true);
});
