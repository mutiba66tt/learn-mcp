Live URL: https://learn-mcp-step-03.mutiba-mcp.workers.dev/mcp
Route: FDE Hackathon

Hours: in class 0 · at home 3 · total 3

Claude drafted parts of these notes; I reviewed them and can explain each one.

# Step 03 notes: Resources and Prompts

## What I built and how to run it

The server has 4 tools (`list_notes`, `get_note`, `create_note`, `delete_note`), a `note://{id}` resource and a `summarize_notes` prompt.
In the `step-03-resources-and-prompts` folder, `npm run dev` runs it on my computer and `npm test` runs the tests.
`npm run deploy` puts it online (I sign in to Cloudflare first and sign out after).

## What I saw when testing (27 December 2026)

| | Claude | ChatGPT |
| --- | --- | --- |
| Saving a note (tool) | Worked | Worked |
| `summarize_notes` prompt | Found under **+** → **Plugins**. I typed the tag `call`; it was attached as a file, `summarize_notes_text`. Claude used `list_notes` and `get_note` and summarized correctly | Not shown under **+** or `@`. I asked in my own words, and it summarized using tools |
| Note as a resource | I found no menu to attach one | Not shown under **+** or `@` |

Both apps saw the same notes: ChatGPT's summary counted two identical call notes. Afterwards I deleted both test notes and removed the ChatGPT connector.

## What I saw in the MCP Inspector (27 December 2026)

- **Resource:** I read a note through the `note://{id}` template, shown as "Account note", and saw its text as `text/plain` (`inspector-resource.png`). This reads the resource; it does not attach it to a chat.
- **Resource list:** it showed `URIs (0)` although I had just created a note. My guess is that the list was loaded before the note existed, but I did not check this.
- **Prompt:** `summarize_notes` with the tag `call` returned its message to the model (`inspector-prompt.png`). The Inspector does not run it through a model.
- **Protocol:** the Inspector connected in its `LEGACY` mode, not the 2026-07-28 `modern` mode, so this test does not show how the newer protocol behaves.
- Afterwards I deleted the test note and closed the Inspector.

## Tool, resource or prompt?

The question I ask for each feature: who should decide to use it? The model (tool), the app or the person attaching something (resource), or the person picking from a menu (prompt).

| Feature | What it is | Why |
| --- | --- | --- |
| `list_notes` | Tool | The model decides when it needs to find notes or get an ID, and it chooses the page. It only reads |
| `get_note` | Tool | The model needs one note's text to answer a question, and chooses which note. It only reads |
| `create_note` | Tool | It changes data. A resource is only read, and a prompt only writes a message |
| `delete_note` | Tool | It changes data for good, so the app should be able to see the call and ask me first |
| `note://{id}` | Resource | It is a document with an address, and reading it changes nothing. It worked in the MCP Inspector; Claude and ChatGPT used tools instead |
| `summarize_notes` | Prompt | A ready-made request that I pick from a menu. It does no work itself; the model uses the tools |

The "list of notes changed" message is not one of the three. It is a notification that goes with the resources.

## Should anything move?

Nothing needs to move in this step.

- **`get_note` and `note://{id}` give the same text, on purpose.** The tool lets the model fetch a note by itself. The resource gives each note an address; reading it worked in the MCP Inspector, while Claude and ChatGPT used tools instead. If I kept only the resource, the model might not be able to read notes in an app that doesn't offer resources to it.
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

My decisions:
- I kept the narrow Cloudflare sign-in with only four permissions, and signed out after the deploy.
- Claude and ChatGPT showed no menu to attach a note as a resource, so I used the MCP Inspector to prove the resource works.
- I used made-up data only, and deleted every test note afterwards.

Reflection:
- What I learned: the difference between a tool, a resource and a prompt.
- What was hard, and how I got past it: nothing was very hard. The only new thing was running the MCP Inspector in PowerShell, and I followed the steps one by one.
- What I will learn next on my own: how sign-in works in Step 4.
