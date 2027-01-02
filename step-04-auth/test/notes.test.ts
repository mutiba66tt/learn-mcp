import { createMcpHandler } from "agents/mcp/server";
import { env, exports } from "cloudflare:workers";
import { beforeAll, expect, it, vi } from "vitest";
import { createServer } from "../src/server.ts";
import type { Caller } from "../src/tenant.ts";
import { signedInToken } from "./helpers.ts";

// structuredContent differs per tool, so the test leaves it untyped (any).
type ToolResult = { content: { text: string }[]; structuredContent?: any; isError?: boolean };

// One tools/call request in the 2026-07-28 style: there is no handshake, so each
// request carries its own protocol version and client details.
type Send = (request: Request) => Promise<Response>;
const toWorker: Send = (request) => exports.default.fetch(request);

// Every call through the Worker now needs a signed-in user.
let token: string;
beforeAll(async () => {
  token = await signedInToken("notes@example.com", "10.1.0.1");
});

async function rpc(
  method: string,
  params: Record<string, unknown>,
  headers: Record<string, string> = {},
  send: Send = toWorker,
) {
  // Returns the result, or { error } when the server answers with a protocol error.
  const request = new Request("http://localhost/mcp", {
    method: "POST",
    headers: {
      // A real client always sends Host; a request built in a test does not.
      Host: "localhost",
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      "MCP-Protocol-Version": "2026-07-28",
      "Mcp-Method": method,
      ...headers,
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method,
      params: {
        ...params,
        _meta: {
          "io.modelcontextprotocol/protocolVersion": "2026-07-28",
          "io.modelcontextprotocol/clientInfo": { name: "test", version: "1.0.0" },
          "io.modelcontextprotocol/clientCapabilities": {},
        },
      },
    }),
  });
  const response = await send(request);
  expect(response.status).toBe(200);

  // The reply is either plain JSON or one server-sent event with a "data:" line.
  const body = await response.text();
  const json = body.startsWith("{") ? body : body.split("\n").find((line) => line.startsWith("data: "))!.slice(6);
  const reply = JSON.parse(json);
  return reply.result ?? { error: reply.error };
}

const call = (name: string, args: Record<string, unknown>): Promise<ToolResult> =>
  rpc("tools/call", { name, arguments: args }, { "Mcp-Name": name });

const read = (result: ToolResult) => result.structuredContent;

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
  // The text on its own must still carry what the model needs.
  expect((await call("get_note", { id })).content[0]!.text).toContain("Wants a price list on Friday");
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

it("tells hosts which tools only read and which one destroys", async () => {
  const { tools } = await rpc("tools/list", {});
  const hints = Object.fromEntries(
    tools.map((tool: any) => [tool.name, [tool.annotations.readOnlyHint, tool.annotations.destructiveHint ?? null]]),
  );
  expect(hints).toEqual({
    list_notes: [true, null],
    get_note: [true, null],
    create_note: [false, false],
    delete_note: [false, true],
  });
});

it("says what to do next when input or storage goes wrong", async () => {
  const message = async (name: string, args: Record<string, unknown>) => {
    const out = await call(name, args);
    expect(out.isError).toBe(true);
    return out.content[0]!.text;
  };

  expect(await message("get_note", { id: "Call with Ali" })).toContain("Call list_notes");
  expect(await message("create_note", { title: "x", body: "x", tag: "urgent" })).toContain("follow_up");

  // Storage fails: the model gets advice, not the internal error.
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(env.NOTES, "put").mockRejectedValue(new Error("KV PUT failed: 429"));
  const failed = await message("create_note", { title: "x", body: "x" });
  expect(failed).toContain("Check with list_notes");
  expect(failed).not.toContain("429");
  vi.restoreAllMocks();
});

const readResource = (uri: string) => rpc("resources/read", { uri }, { "Mcp-Name": uri });

it("publishes each note as a resource", async () => {
  const { structuredContent: note } = await call("create_note", { title: "Resource note", body: "Price list on Friday" });
  const uri = `note://${note.id}`;

  const { resourceTemplates } = await rpc("resources/templates/list", {});
  expect(resourceTemplates).toMatchObject([{ uriTemplate: "note://{id}" }]);

  const { resources } = await rpc("resources/list", {});
  expect(resources).toContainEqual(expect.objectContaining({ uri, name: "Resource note", mimeType: "text/plain" }));

  const { contents } = await readResource(uri);
  expect(contents).toEqual([{ uri, mimeType: "text/plain", text: "Price list on Friday" }]);
});

it("answers an unknown or malformed note URI with an error", async () => {
  for (const uri of ["note://1234567890123-deadbeef", "note://not-an-id"]) {
    const reply = await readResource(uri);
    expect(reply.error.code).toBe(-32602);
    expect(reply.contents).toBeUndefined();
  }
});

it("offers the summarize_notes prompt, with an optional tag", async () => {
  const { prompts } = await rpc("prompts/list", {});
  expect(prompts).toMatchObject([{ name: "summarize_notes", arguments: [{ name: "tag" }] }]);
  expect(prompts[0].arguments[0].required).toBeFalsy();

  const get = (args: Record<string, string>) =>
    rpc("prompts/get", { name: "summarize_notes", arguments: args }, { "Mcp-Name": "summarize_notes" });
  expect((await get({})).messages[0].content.text).toContain("Summarize my account notes.");
  expect((await get({ tag: "call" })).messages[0].content.text).toContain("notes tagged call");
  expect((await get({ tag: "urgent" })).error.code).toBe(-32602);
});

// Only the server's side is tested here. Delivery to an open subscriptions/listen
// stream fails inside the test runner (cross-request I/O), so check it with the
// two curl commands against `npm run dev`.
it("asks to notify clients when a note is created or deleted, and only then", async () => {
  const changed = vi.fn();
  const caller: Caller = { userId: "u", orgId: "o", role: "admin", scopes: ["notes:read", "notes:write"] };
  const handler = createMcpHandler(() => createServer(caller, changed));
  const run = (name: string, args: Record<string, unknown>) =>
    rpc("tools/call", { name, arguments: args }, { "Mcp-Name": name }, (request) => handler.fetch(request));

  const { structuredContent: note } = await run("create_note", { title: "Notify", body: "x" });
  expect(changed).toHaveBeenCalledTimes(1);

  await run("list_notes", {});
  await run("get_note", { id: note.id });
  expect(changed).toHaveBeenCalledTimes(1);

  await run("delete_note", { id: note.id });
  expect(changed).toHaveBeenCalledTimes(2);

  // Nothing was deleted the second time, so there is nothing to announce.
  await run("delete_note", { id: note.id });
  expect(changed).toHaveBeenCalledTimes(2);
});
