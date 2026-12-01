# Durable tmux

A tmux-style terminal in the browser where every pane is its own Linux machine, and every machine is a Durable Actor.

![Four panes, each its own Linux box: Claude Code building a snake game, a fresh Claude Code install, and two shells](docs/screenshot.webp)

Each `LinuxBox` actor runs its own [unkernel](https://github.com/pithings/unkernel) VM (Linux compiled to wasm, booting Debian 13 with networking) inside the actor's Bun process. New panes and windows get a fresh box. A `Workspace` actor stores the layout and a permanent list of every box the workspace has used. Closing a pane never drops its box, so a machine with files or a login on it can always be reopened from the Boxes panel (`Ctrl+B, M`). The layout survives reloads and stays in sync across tabs.

```
 Browser (client/tmux.html) ── HTTP ──► Bun server (client/server.ts) ── typed RPC ──► actors
        │                                                                              │
        ├── WebSocket per pane ──► LinuxBox(<box>)   @Resource UnkernelVM: Debian in wasm
        │                               │            snapshot in the actor's SQLite
        │                               └─ onAlarm heartbeat: awake while busy, asleep when idle
        └── WebSocket ───────────► Workspace(<ws>)   @Persisted @Emittable layout + boxes
```

## How it works

- **The VM is a `@Resource`.** The runtime calls `onResume()` when a box wakes (boot, or restore the last snapshot) and `onGracefulShutdown()` before it sleeps (snapshot the machine, open shells included). See `actor/src/UnkernelVM.ts`.
- **Boxes sleep when the guest is idle.** A heartbeat alarm checks the guest's CPU, network, disk and output every few seconds. While it's busy (a build, Claude Code waiting on its API) the alarm keeps the actor awake; once it's idle, the alarm lapses and the actor sleeps.
- **Crash safety.** Busy boxes also checkpoint every 30 seconds, so a crash that skips the graceful shutdown loses very little.
- **Panes are WebSockets.** Each pane connects straight to its box with the shell's name in the socket metadata. Reconnecting replays the scrollback, so a reload shows exactly what was on screen.

## Run it

Needs [Bun](https://bun.sh) 1.4.2+ (for JSPI) and the Terse CLI (`bun add -g terse-cli`).

From this repository:

```sh
bun run example durable-tmux
```

Or by hand:

```sh
cd actor && bun install && terse actor dev                         # terminal 1
cd client && bun install && terse actor generate && bun run start  # terminal 2
```

Open http://127.0.0.1:7181/?ws=main. The first box downloads the Debian image (cached in `~/.cache/unkernel`) and boots in a few seconds.

Every shortcut is two steps: hold Ctrl and press B, let go, then press the key. The bar at the top of the page shows the basic ones, and each hint there is also clickable.

| Keys | Does |
| --- | --- |
| `Ctrl+B, %` / `Ctrl+B, "` | split right / down; the new pane is a fresh Linux box |
| `Ctrl+B, M` | Boxes panel: every box in the workspace; reopen one, rename it, or open another shell on it |
| `Ctrl+B, ←↑→↓`, `Ctrl+B, O` | move between panes |
| `Ctrl+B, Z` / `Ctrl+B, X` | zoom / close pane |
| `Ctrl+B, C` | new window on a fresh box |
| `Ctrl+B, N` / `P` / `0-9` / `,` | next, previous, pick, rename window |
| `Ctrl+B, H` | show or hide the shortcut bar |
| `Ctrl+B, Ctrl+B` | send Ctrl+B to the shell |
| `Ctrl+B, ?` | all shortcuts |

Drag the gaps between panes to resize them.

There is also a one-shot CLI, run from `client/` while the actors are up: `bun run cli exec --id box 'uname -a'`, `bun run cli reset --id box`.

## Layout

| Path | What it is |
|---|---|
| `actor/src/actors.ts` | `LinuxBox` and `Workspace` actors |
| `actor/src/UnkernelVM.ts` | The VM resource: boot, restore, snapshot, busy detection |
| `actor/src/ShellSession.ts` | One named shell in the guest, its scrollback and batched output |
| `client/server.ts` | Bun server: the page, WebSocket grants, workspace API |
| `client/tmux.html` | The tmux UI (xterm.js) |
| `client/index.ts` | One-shot CLI: `exec` and `reset` |
| `client/generated/` | Typed client from `terse actor generate` (don't edit) |
