Live server: https://learn-mcp-step-01.mutiba-mcp.workers.dev/mcp

# Step 01 notes: Hello World

Route:  FDE Hackathon
Hours: in class _0__ · at home _8__ · total __8_

## What I built and how to run it

A remote MCP server on Cloudflare Workers with two read-only tools and no sign-in yet:

- `greet` takes a `name` and returns a greeting.
- `get_time` takes an optional IANA `timezone` (default `UTC`) and returns the current time.

`src/index.ts` creates the handler once. `src/server.ts` builds a new `McpServer` for every request.

Run all commands from the `step-01-hello-world` folder. Install once:

```powershell
npm install
```

### Run

```powershell
npm run dev
```

The server is then at the local address it prints, plus `/mcp` (usually `http://localhost:5173/mcp`).

To try the tools, start the MCP Inspector in a second terminal, add a `streamable-http` server with that URL and connect:

```powershell
npx @modelcontextprotocol/inspector
```

### Test

```powershell
npm test
```

This sends 20 `greet` calls at once and checks that each reply has its own name.

```powershell
npm run typecheck
```

### Deploy

Sign in first, and approve it in the browser:

```powershell
npx cf auth login
```

```powershell
npm run deploy
```


## Reflection

- What I learned: I learned how to connect my own MCP server to Claude and ChatGPT as a connector.
- What was hard, and how I got past it: Nothing was very hard. I learned each step and applied it right away. Two small problems were an old Node version and a missing Cloudflare subdomain, and I fixed them by upgrading Node and choosing a subdomain.
- What I will learn next on my own: I want to learn how to connect more MCP servers, including bigger ones, to Claude and ChatGPT.