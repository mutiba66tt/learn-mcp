import { McpServer } from "@modelcontextprotocol/server";
import { env } from "cloudflare:workers";
import * as z from "zod";

const PREFIX = "note:";
const TAGS = ["general", "call", "meeting", "follow_up"] as const;

const noteId = z
  .string()
  .regex(/^\d{13}-[0-9a-f]{8}$/, "Not a note ID. Call list_notes to get the IDs.")
  .describe("The note's ID exactly as list_notes or create_note returned it, not its title");

// What the tools return. One schema gives the TypeScript type, the run-time check
// and the JSON Schema that clients see.
const noteSummary = z.object({
  id: z.string(),
  title: z.string(),
  tag: z.enum(TAGS),
  createdAt: z.string().describe("When the note was saved, ISO 8601 in UTC"),
});

// What list_notes needs is stored as KV metadata, so listing never has to read
// every note's full text.
type Summary = Omit<z.infer<typeof noteSummary>, "id">;

// Only create_note writes notes, but a key added by hand would have no metadata.
const UNKNOWN: Summary = { title: "(untitled)", tag: "general", createdAt: "" };

// Hints for the host, not a security control. None of these tools reaches outside
// this server, so openWorldHint is false for all of them.
const READ = { readOnlyHint: true, openWorldHint: false };
// Adds a note without touching others. Calling it twice saves two notes.
const CREATE = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false };
// Removes a note for good. Calling it again changes nothing more.
const DELETE = { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false };

// KV lists keys in alphabetical order, so the ID starts with a countdown: a newer
// note gets a smaller number and is listed first.
function newNoteId(): string {
  const countdown = String(9_999_999_999_999 - Date.now()).padStart(13, "0");
  return `${countdown}-${crypto.randomUUID().slice(0, 8)}`;
}

// A short text for people, plus the same facts as data for code and the model.
function result<T extends Record<string, unknown>>(text: string, structuredContent: T) {
  return { content: [{ type: "text" as const, text }], structuredContent };
}

function notFound(id: string) {
  const text = `No note has the ID "${id}". Call list_notes to find the right one.`;
  return { content: [{ type: "text" as const, text }], isError: true };
}

const oneLine = (note: z.infer<typeof noteSummary>) =>
  `${note.title} [${note.tag}] ${note.createdAt.slice(0, 10)} (ID ${note.id})`;

// The handler calls this for every request, so no request ever shares a server
// with another one.
export function createServer(): McpServer {
  const server = new McpServer({ name: "learn-mcp-step-02", version: "1.0.0" });

  server.registerTool(
    "list_notes",
    {
      title: "List account notes",
      description:
        "List account notes, newest first, as short summaries: ID, title, tag and date, without the note text. Use it when the user asks to see, find or check their notes, and to get a note's ID. To read what a note says, call get_note.",
      inputSchema: z.object({
        limit: z.number().int().min(1).max(50).default(20).describe("How many notes to return in one page"),
        cursor: z
          .string()
          .max(1024)
          .optional()
          .describe("The next cursor from the previous page. Leave it out for the first page."),
      }),
      outputSchema: z.object({
        notes: z.array(noteSummary),
        nextCursor: z.string().optional().describe("Present only when there are more notes"),
      }),
      annotations: READ,
    },
    async ({ limit, cursor }) => {
      const page = await env.NOTES.list<Summary>({ prefix: PREFIX, limit, cursor });
      const notes = page.keys.map((key) => ({ id: key.name.slice(PREFIX.length), ...(key.metadata ?? UNKNOWN) }));
      const nextCursor = page.list_complete ? undefined : page.cursor;

      const lines = notes.length === 0 ? ["No notes found."] : notes.map((note) => `- ${oneLine(note)}`);
      if (nextCursor) lines.push(`There are more notes. Next cursor: ${nextCursor}`);
      return result(lines.join("\n"), { notes, nextCursor });
    },
  );

  server.registerTool(
    "get_note",
    {
      title: "Read a note",
      description:
        "Read one note's full text by its ID. Use it when the user asks what a note says or wants its details. If you do not have the ID, call list_notes first.",
      inputSchema: z.object({ id: noteId }),
      outputSchema: noteSummary.extend({ body: z.string() }),
      annotations: READ,
    },
    async ({ id }) => {
      const { value, metadata } = await env.NOTES.getWithMetadata<Summary>(PREFIX + id);
      if (value === null) return notFound(id);
      const note = { id, ...(metadata ?? UNKNOWN), body: value };
      return result(`${oneLine(note)}\n\n${value}`, note);
    },
  );

  server.registerTool(
    "create_note",
    {
      title: "Save a new note",
      description:
        "Save a new account note, for example what was said on a call or what to follow up. Use it when the user asks to note, save, record or remember something about a customer or account. It does not change existing notes.",
      inputSchema: z.object({
        title: z.string().trim().min(1).max(100).describe("Short title, for example 'Call with Ali, Karachi Foods'"),
        body: z.string().trim().min(1).max(4000).describe("The note text, in the user's own words"),
        tag: z
          .enum(TAGS)
          .default("general")
          .describe("call, meeting or follow_up (something still to do); general for anything else"),
      }),
      outputSchema: noteSummary,
      annotations: CREATE,
    },
    async ({ title, body, tag }) => {
      const id = newNoteId();
      const metadata: Summary = { title, tag, createdAt: new Date().toISOString() };
      await env.NOTES.put(PREFIX + id, body, { metadata });
      return result(`Saved note "${title}" with ID ${id}.`, { id, ...metadata });
    },
  );

  server.registerTool(
    "delete_note",
    {
      title: "Delete a note",
      description:
        "Permanently delete one note by its ID. It cannot be undone. Use it only when the user asks to delete or remove a note. If you do not have the ID, call list_notes first.",
      inputSchema: z.object({ id: noteId }),
      outputSchema: z.object({ id: z.string(), deleted: z.literal(true) }),
      annotations: DELETE,
    },
    async ({ id }) => {
      // KV's delete succeeds even for a missing key, so look first.
      if ((await env.NOTES.get(PREFIX + id)) === null) return notFound(id);
      await env.NOTES.delete(PREFIX + id);
      return result(`Deleted note ${id}.`, { id, deleted: true as const });
    },
  );

  return server;
}
