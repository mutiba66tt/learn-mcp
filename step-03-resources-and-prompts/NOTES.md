# Step 03 notes: Resources and Prompts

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
