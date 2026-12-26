# A bad tool and a good tool

Both are meant to delete a note. The bad one is in [bad-delete-note.ts](bad-delete-note.ts) and is not part of the server. The good one is `delete_note` in [server.ts](../src/server.ts).

A model never reads the code that does the work. It chooses a tool from the name, the description and the input schema.

| | Bad: `note` | Good: `delete_note` | Why it matters |
| --- | --- | --- | --- |
| Name | One vague word | Says the action and the thing | "Delete that note" matches the name |
| Description | None | What it does, that it cannot be undone, when to use it, where to get the ID | The model knows when to call it, and when not to |
| Input | `data`: any text | `id`: a fixed format, with a description | A title sent by mistake is refused, with advice |
| Output | "ok" | The deleted ID, as data and as text | The model can report exactly what happened |
| Wrong ID | "ok" | "No note has the ID … Call list_notes" | The model can correct itself, not claim success |
| Annotations | None | `destructiveHint: true` | The app can ask the user first, and can tell it apart from a read |

## What would go wrong with the bad one

A user says, "Delete the note about Ali." The model has to guess that `note` deletes, and guess what to put in `data`: perhaps `"Ali"`, or `"delete Ali"`. The answer is "ok", so the model may tell the user the note is gone when nothing was deleted.

With `delete_note`, the description sends the model to `list_notes` for the ID first, and the schema refuses anything that is not an ID.

## What this comparison does not show

These are reasons to expect the good version to be called correctly more often. No call rates were measured here. The test with real prompts in Claude and ChatGPT comes in instruction 7.
