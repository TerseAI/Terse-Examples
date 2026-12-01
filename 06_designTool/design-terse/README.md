# Design Terse

A multiplayer design tool where every canvas is a Durable Actor: live frames, cursors and presence, with an MCP server so AI agents can design alongside you.

![A Design Terse canvas with two mobile frames and a desktop landing page](docs/canvas.png)

For the full story, read the [blog post](https://www.useterse.ai/blog/building-a-multiplayer-ai-tool).

```
 Browser (client/web) ── HTTP ──► Express (client/backend) ── typed RPC ──► Canvas(<canvasId>)
        │                     │      WorkOS auth · Postgres ACL                 │  its own SQLite: frames
        │                     │                                                 │
 AI agent ── MCP ─────────────┘                                                 │
        │                                                                       │
        └──────────── WebSocket (signed by the backend) ───────────────────────┘
                      frames · moves · presence · cursors
```

## How it works

- **One actor per canvas.** `Canvas` (`actor/src/actor.ts`) keeps the frames in its own SQLite database and broadcasts every change to the open browsers. No pub/sub, no locking, no JSON blobs in Postgres.
- **The backend authorizes, the actor syncs.** Express checks the WorkOS session and the canvas's access list in Postgres, then hands the browser a signed WebSocket URL with the user's name and avatar as metadata. The browser connects straight to the actor.
- **Agents use RPC.** The MCP server (`client/backend/src/mcp.ts`) is trusted, so it calls `Canvas` methods directly. Its edits reach every open browser like anyone else's.
- **Shared types.** `client/schemas` holds the zod schemas the actor, backend and frontend all validate against.

## Run it

You need Bun 1.4.2+, the Terse CLI, a Postgres database, and a [WorkOS](https://workos.com) account for login.

1. Copy `client/backend/.env.example` to `client/backend/.env.local` and fill it in. (Tip: point an agent with computer use at it to set up the WorkOS side.)
2. Create the tables: `cd client && bun install && bun run db:migrate`

Then, from this repository:

```sh
bun run example design-terse
```

Or by hand:

```sh
cd actor && bun install && terse actor dev     # terminal 1, port 7100
cd client && bun install && bun run start      # terminal 2: backend on 3000, web on 5173
```

Open http://localhost:5173.

## Layout

| Path | What it is |
|---|---|
| `actor/src/actor.ts` | The `Canvas` actor |
| `actor/src/db/` | Drizzle schema and migrations for the canvas's SQLite (`bun run db:generate` after editing the schema) |
| `client/backend/` | Express: WorkOS auth, canvas list and access in Postgres (Prisma), WebSocket grants, MCP server |
| `client/web/` | Vite + React canvas UI |
| `client/schemas/` | Shared zod schemas |
| `client/backend/generated/` | Typed client from `terse actor generate` (don't edit) |
