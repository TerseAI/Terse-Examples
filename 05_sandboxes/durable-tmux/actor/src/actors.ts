// # Durable tmux: a Linux machine in every actor

// A tmux-style terminal in the browser where every pane is its own Linux box.

// Each box is a `LinuxBox` actor that runs a full Linux VM (unkernel: Linux compiled to wasm, booting Debian)
// inside the actor's own process. Close the tab, kill the server, come back tomorrow: the box is still there,
// with your files, your shell history, and whatever was on screen.

// The pieces:
// - `LinuxBox`: one actor per machine. Its VM is a @Resource, so it boots (or restores) when the actor wakes up.
// - `UnkernelVM` (./UnkernelVM.ts): the VM itself, snapshotted into the actor's SQLite so it survives sleep and crashes.
// - `ShellSession` (./ShellSession.ts): one named shell inside the VM, streamed to every pane watching it.
// - `Workspace`: the tmux layout and the list of boxes, synced live to every open tab.

import { Actor, Compute, Emittable, Ephemeral, Interleave, Persisted, Resource, unchecked, type ActorSocket, type Unchecked } from "terse-sdk/actor"
import type { PtyEnd } from "unkernel"
import { z } from "zod"
import { UnkernelVM } from "./UnkernelVM.js"

// ## The types the client sees

// `terse actor generate` turns these into the typed client in client/generated.

export type ExecOutput = { stdout: string; stderr: string; exitCode: number | null }

// One socket per pane: the metadata names the shell session on this box that the pane shows.
export type PaneMetadata = { session: string; cols: number; rows: number }
export type TerminalIn = { type: "input"; data: string } | { type: "resize"; cols: number; rows: number } | { type: "close" } | { type: "wake" }
export type TerminalOut = { type: "output"; session: string; data: string } | { type: "ended"; session: string; reason: string }

export type LayoutNode = { kind: "pane"; id: string; box: string } | { kind: "split"; dir: "row" | "column"; ratio: number; a: LayoutNode; b: LayoutNode }
export type LayoutWindow = { name: string; root: LayoutNode; active: string }
export type WorkspaceLayout = { windows: LayoutWindow[]; activeWindow: number }
export type BoxRecord = { name: string; label: string; createdAt: number }
export type WorkspaceState = { layout: Unchecked<WorkspaceLayout> | null; boxes: BoxRecord[] }

// Under the runtime's idle timeout, so a heartbeat that finds work keeps the actor awake.
const HEARTBEAT_MS = 5_000
const CHECKPOINT_WHILE_BUSY_MS = 30_000

type PaneSocket = ActorSocket<PaneMetadata, TerminalOut>

// ## LinuxBox: one actor, one machine

// The generics are the same three as in hello world:
// * `PaneMetadata`: what a pane sends when it connects (which shell, and how big the terminal is)
// * `TerminalIn`: messages from a pane (keystrokes, resizes, close)
// * `TerminalOut`: messages to the panes (terminal output, "this shell ended")

// @Compute asks for a bigger machine than the default: the guest's whole root file system lives in RAM.
@Compute({ cpu: 1, memoryMiB: 3072 })
export class LinuxBox extends Actor<PaneMetadata, TerminalIn, TerminalOut> {
    // @Ephemeral fields aren't saved and may reset between calls, which is fine for bookkeeping like this.
    @Ephemeral private lastCheckpointAt = 0
    @Ephemeral private changedSinceCheckpoint = false

    // @Resource is the interesting bit. The runtime calls the resource's `onResume()` every time the actor wakes,
    // and `onGracefulShutdown()` before it sleeps. UnkernelVM uses those to restore the VM from its last snapshot
    // and to save a fresh one, so the machine keeps running across sleeps as if nothing happened.
    //
    // Shell output arrives on its own schedule, not during an actor call, so it reaches the panes through the
    // actor's own reference (`LinuxBox.get(this.id).broadcast`) rather than `this.broadcast`.
    @Resource private machine = new UnkernelVM(this.db, {
        output: (session, data) => LinuxBox.get(this.id).broadcast({ type: "output", session, data }),
        ended: (session, end) => LinuxBox.get(this.id).broadcast({ type: "ended", session, reason: describeEnd(end) }),
    })

    // ### RPC methods

    // Any async method is callable from the client: `actors.LinuxBox.get("box").exec("uname -a")`.
    // The same ID always reaches the same machine.

    async exec(command: string): Promise<ExecOutput> {
        const { stdout, stderr, exitCode } = await this.machine.exec(command)
        return { stdout: String(stdout), stderr: String(stderr), exitCode }
    }

    async sessions(): Promise<string[]> {
        return this.machine.listSessions()
    }

    async reset(): Promise<void> {
        await this.machine.reset()
    }

    // ### Panes are WebSockets

    // When a pane connects, open (or reattach to) its shell and replay the scrollback, so a reload
    // shows exactly what was on screen before.
    async onConnect(socket: PaneSocket): Promise<void> {
        const { session, cols, rows } = socket.metadata
        const shell = await this.machine.open(session, { cols, rows })
        socket.send({ type: "output", session, data: shell.scrollback })
        this.changedSinceCheckpoint = true
        this.#scheduleHeartbeat()
    }

    // Keystrokes and resizes from a pane. Every message is an actor call, so typing also keeps the box awake.
    async onMessage(socket: PaneSocket, message: TerminalIn): Promise<void> {
        const { session } = socket.metadata
        // A wake (a click, or the focused pane's client heartbeat) only needs to be a call: that alone resets the idle timeout.
        if (message.type === "wake") return
        this.changedSinceCheckpoint = true
        this.#scheduleHeartbeat()
        if (message.type === "close") return this.machine.close(session)
        if (message.type === "resize") {
            socket.metadata = { session, cols: message.cols, rows: message.rows }
            return this.machine.resize(session, message)
        }
        await this.machine.write(session, message.data, socket.metadata)
    }

    // ### Sleeping when idle, with alarms

    // Actors sleep when nobody calls them. That's what we want for an idle box, but not for one running a build
    // with nobody typing. So a heartbeat alarm checks the guest every few seconds:
    // * Busy (CPU, network, disk, or output): set the alarm again. The alarm is a call, so the box stays awake.
    // * Idle: let the alarm lapse, and the actor goes to sleep. The VM snapshot brings it back on the next call.

    // Snapshots are only taken when something changed, since one can be 100+ MB once Claude Code is installed.
    // @Interleave lets keystrokes through while a checkpoint compresses, which takes seconds on a big box.
    @Interleave
    async onAlarm(): Promise<void> {
        const busy = this.machine.isBusy()
        if (busy) this.changedSinceCheckpoint = true
        const due = busy ? Date.now() - this.lastCheckpointAt > CHECKPOINT_WHILE_BUSY_MS : this.changedSinceCheckpoint
        if (due) {
            // Cleared before the await, so input that arrives during the checkpoint marks the box changed again.
            this.changedSinceCheckpoint = false
            this.lastCheckpointAt = Date.now()
            await this.machine.checkpoint()
        }
        if (busy) this.alarm.set(Date.now() + HEARTBEAT_MS)
    }

    // Keystrokes don't push a pending heartbeat back, so a long burst of typing still gets checked and checkpointed.
    #scheduleHeartbeat(): void {
        if (this.alarm.get() === null) this.alarm.set(Date.now() + HEARTBEAT_MS)
    }
}

// ## Workspace: the layout, synced across tabs

// The tmux layout plus every box the workspace has ever used. Closing panes never drops a box, so a machine
// with a login on it can't be lost track of.

// No WebSocket messages in or out (`null, null`): tabs connect only to watch state.
export class Workspace extends Actor<null, null, null> {
    // @Persisted saves every assignment. Arrays and objects are reassigned (never mutated) so the change is saved.
    // @Emittable pushes each change to every connected socket, which is how every open tab stays in sync.
    @Persisted @Emittable layout: Unchecked<WorkspaceLayout> | null = null
    @Persisted @Emittable boxes: BoxRecord[] = []
    @Persisted private boxesCreated = 0

    async getState(): Promise<WorkspaceState> {
        return { layout: this.layout, boxes: this.boxes }
    }

    // The layout comes from the browser, so it's validated with zod. `Unchecked` keeps the recursive layout type
    // out of the generated contract, and zod checks it here instead.
    async setLayout(layout: Unchecked<WorkspaceLayout>): Promise<void> {
        const parsed = workspaceLayoutSchema.parse(layout)
        const known = new Set(this.boxes.map(b => b.name))
        const added = layoutBoxes(parsed).filter(name => !known.has(name))
        if (added.length > 0) this.boxes = [...this.boxes, ...added.map(name => this.#newRecord(name))]
        this.layout = unchecked(parsed)
    }

    async renameBox(name: string, label: string): Promise<void> {
        this.boxes = this.boxes.map(b => (b.name === name ? { ...b, label: label.trim() || b.label } : b))
    }

    #newRecord(name: string): BoxRecord {
        this.boxesCreated += 1
        return { name, label: `box ${this.boxesCreated}`, createdAt: Date.now() }
    }
}

// That's it! Two actors, and every pane is a Linux machine that survives anything.

// ## Helpers

const boxNameSchema = z.string().regex(/^[A-Za-z0-9._-]{1,128}$/)
const layoutNodeSchema: z.ZodType<LayoutNode> = z.lazy(() =>
    z.union([
        z.object({ kind: z.literal("pane"), id: z.string(), box: boxNameSchema }),
        z.object({ kind: z.literal("split"), dir: z.enum(["row", "column"]), ratio: z.number(), a: layoutNodeSchema, b: layoutNodeSchema }),
    ]),
)
const workspaceLayoutSchema: z.ZodType<WorkspaceLayout> = z.object({
    windows: z.array(z.object({ name: z.string(), root: layoutNodeSchema, active: z.string() })),
    activeWindow: z.number().int(),
})

function layoutBoxes(layout: WorkspaceLayout): string[] {
    const names: string[] = []
    const walk = (node: LayoutNode): void => {
        if (node.kind === "pane") names.push(node.box)
        else { walk(node.a); walk(node.b) }
    }
    for (const window of layout.windows) walk(window.root)
    return [...new Set(names)]
}

function describeEnd(end: PtyEnd): string {
    if (end.type === "exit") return `exited with code ${end.code}`
    if (end.type === "signal") return `killed by signal ${end.signal}`
    return end.type
}
