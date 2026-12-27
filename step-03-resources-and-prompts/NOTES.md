# Step 03 notes: Resources and Prompts

## Tool, resource or prompt?

The question I ask for each feature: who should decide to use it? The model (tool), the app or the person attaching something (resource), or the person picking from a menu (prompt).

| Feature | What it is | Why |
| --- | --- | --- |
| `list_notes` | Tool | The model decides when it needs to find notes or get an ID, and it chooses the page. It only reads |
| `get_note` | Tool | The model needs one note's text to answer a question, and chooses which note. It only reads |
| `create_note` | Tool | It changes data. A resource is only read, and a prompt only writes a message |
| `delete_note` | Tool | It changes data for good, so the app should be able to see the call and ask me first |
| `note://{id}` | Resource | It is a document with an address. I choose to attach it to a chat, and reading it changes nothing |
| `summarize_notes` | Prompt | A ready-made request that I pick from a menu. It does no work itself; the model uses the tools |

The "list of notes changed" message is not one of the three. It is a notification that goes with the resources.

## Should anything move?

Nothing needs to move in this step.

- **`get_note` and `note://{id}` give the same text, on purpose.** The tool lets the model fetch a note by itself. The resource lets me attach one. If I kept only the resource, the model might not be able to read notes in an app that doesn't offer resources to it.
- **`list_notes` also overlaps with the resource list.** It stays for the same reason. The resource list shows only the newest 50 notes, while the tool can page through all of them.
- **`summarize_notes` is the one that may move later.** At step 10 the same instructions could become a skill, which the model can load without me picking it from a menu.
- **A possible improvement, not a move:** `list_notes` has no `tag` filter, so "summarize my call notes" means reading every page and picking out the calls.

## Why MCP prompts are rarely used today

A prompt is a ready-made request that a person picks from a menu. This server has one, `summarize_notes`. Prompts are still in the MCP specification and are not deprecated, but they are rarely used: servers now ship reusable procedures as skills over MCP instead. One plain weakness: the person has to know the prompt exists and pick it, and each app shows prompts in its own way, or not at all. Just asking "summarize my notes" never uses it.

## How a skill served over MCP is different (step 10)

A skill is a set of written instructions for a task, which the server offers to the app.

| | Prompt | Skill over MCP |
| --- | --- | --- |
| Who picks it | A person, from a menu | The model, when the task matches the skill |
| When it loads | When the person picks it, as messages in the chat | Only when it is needed; until then the model sees a short description |
| Across apps | The person has to find it in each app's menu | The same request in plain words can lead to it, with no menu to find |

That is why a skill is expected to work better across apps. It is not a promise: support for Skills over MCP is still being rolled out, so an app may not load them yet. Step 10 is where I will test this.
