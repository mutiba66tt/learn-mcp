// A DELIBERATELY BAD version of delete_note, kept only to compare with the good
// one in ../src/server.ts. Do not copy it into the server.
//
// It cannot be called: nothing imports this file, it exports nothing, it never
// receives an McpServer, and its handler never touches the notes.
import * as z from "zod";

const badDeleteNote = {
  // Vague: "note" could mean read, save or delete.
  name: "note",
  config: {
    // No title, no description, no output schema and no annotations.
    // Loose: any string of any length, and nothing says what goes in it.
    inputSchema: z.object({ data: z.string() }),
  },
  // Says "ok" whatever happens, so a wrong ID looks like success.
  handler: async (_input: { data: string }) => ({ content: [{ type: "text" as const, text: "ok" }] }),
};

// Marks this file as a module, without giving anyone anything to import.
export {};
