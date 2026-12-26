Live server: https://learn-mcp-step-02.mutiba-mcp.workers.dev/mcp

# Step 02 notes: Designing Good Tools

Route:FDE Hackathon
Hours: in class 0 · at home 2· total 2

## What I built and how to run it

A remote MCP server on Cloudflare Workers with four notes tools. The notes are stored in Workers KV (`learn-mcp-step-02-notes`, bound as `NOTES`), so every copy of the Worker sees them.

- `list_notes` returns short summaries, newest first, one page at a time.
- `get_note` returns one note's full text.
- `create_note` saves a note with a title, text and tag (`general`, `call`, `meeting` or `follow_up`).
- `delete_note` deletes one note.

`src/server.ts` defines the tools. `examples/` holds a deliberately bad tool and a comparison; it is not part of the server.

**The server has no sign-in yet.** Anyone with the URL can read, add and delete notes, so use made-up data only.

Run all commands from the `step-02-tool-design` folder. Install once:

```powershell
npm install
```

### Run

```powershell
npm run dev
```

The server is then at the local address it prints, plus `/mcp`. It uses a simulated KV on this computer, not the live notes.

To try the tools, start the MCP Inspector in a second terminal, add a `streamable-http` server with that URL and connect:

```powershell
npx @modelcontextprotocol/inspector
```

### Test

```powershell
npm test
```

```powershell
npm run typecheck
```

### Deploy

Sign in with only the permissions needed, and check the approval page before approving it:

```powershell
npx cf auth login --scopes account:read user:read workers_scripts:write workers_kv:write
```

```powershell
npm run deploy
```

Sign out afterwards:

```powershell
npx cf auth logout
```

## What I found when testing in Claude and ChatGPT

| Prompt | Claude picked | ChatGPT picked |
| --- | --- | --- |
| 1. Please note that I spoke with Test Customer at Example Traders today. They want a price list on Friday. | `create_note` (tag `follow_up`), seen | Not tested separately (I started with prompt 2) |
| 2. What notes do I have? | `list_notes`, seen | `list_notes`, seen ("Listing Account Notes") |
| 3. What did I write about Example Traders? | `get_note`, seen | `get_note` (not confirmed: the answer showed the full note text, but the tool name was not visible) |
| 4. Remember that I need to call Sample Stores next week. | `create_note` (tag `follow_up`), seen | `create_note` (not confirmed: the reply did not show "Used learn-mcp-step-02"; a later delete by ID worked, which suggests it did) |
| 5. Remove the note about Sample Stores. | `delete_note` (not confirmed in my copy) | `delete_note`, seen ("Used learn-mcp-step-02", "Deleting note by ID") |

For prompt 5, Claude asked me to confirm the permanent delete. After I said yes, the note was gone: `list_notes` showed only the Example Traders note.

Cleanup: I also removed the Example Traders note in ChatGPT.

Confirmations:

- Claude asked before `delete_note`.
- ChatGPT asked "Allow" before it ran tools.

Screenshots: [claude.png](claude.png) and [chatgpt.png](chatgpt.png). In the ChatGPT one, I named the connector in the message.

## My decisions
- I stored notes in Workers KV, not in memory, because Cloudflare runs many copies of the Worker and a note kept in one copy would be missing in another.
- I made delete_note a separate tool, so it can have its own destructive label and Claude asks before deleting.

## Practice

Practice:

## Reflection

- What I learned: I learned to give each note an ID that starts with a countdown number, so newer notes are listed first. I built four tools: list_notes, get_note, create_note and delete_note.
- What was hard, and how I got past it: It was moderately hard. The Cloudflare sign-in asked for 478 permissions, which worried me, so I signed out and signed in again with only f- What I will learn next on my own: I want to learn how sign-in works, because my server is public right now and anyone can delete notes.our permissions.
