// # A multiplayer design tool

// Think Figma-lite: a canvas of HTML frames that several people (and AI agents, over MCP) edit together,
// with live cursors and presence.

// The usual way to build this: a WebSocket server, a pub/sub layer to fan out changes, JSON blobs in Postgres,
// and locking so two people dragging the same frame don't clobber each other.

// With Durable Actors, every canvas is one actor: its own tiny server with its own SQLite database.
// All edits to a canvas run through that one actor, one at a time, so there is nothing to lock.

import { canvasClientMessageSchema } from "@design-terse/schemas"
import { eq } from "drizzle-orm"
import { Actor, Ephemeral, type ActorContext, type ActorSocket } from "terse-sdk/actor"
import { drizzle, migrate } from "terse-sdk/drizzle"
import migrations from "./db/migrations/migrations.js"
import * as schema from "./db/schema.js"

// ## The types

// `terse actor generate` turns these into the typed client the backend uses (client/backend/generated).

export type Frame = { id: string; html: string; x: number; y: number; width: number; height: number }
export type FramePosition = { id: string; x: number; y: number }
export type CanvasData = { frames: Frame[] }

export type Point = { x: number; y: number }
/** Who's on the other end of a connection, set by the backend when it prepares the WebSocket. */
export type CanvasMetadata = { userId: string; name: string; avatarUrl: string | null }
/** A connection to the canvas; `id` is the socket's. */
export type Peer = CanvasMetadata & { id: string }

// What browsers send: edits to frames, and where their cursor is.
export type CanvasIncoming =
    | { type: "saveFrame"; frame: Frame }
    | ({ type: "moveFrame" } & FramePosition)
    | { type: "deleteFrame"; id: string }
    | { type: "cursor"; position: Point | null }
// What the canvas sends back: the full state on connect, then every change as it happens.
export type CanvasOutgoing =
    | { type: "canvas"; frames: Frame[]; peers: Peer[]; selfId: string }
    | { type: "frame"; frame: Frame }
    | ({ type: "frameMoved" } & FramePosition)
    | { type: "frameDeleted"; id: string }
    | { type: "presence"; peers: Peer[] }
    | { type: "cursor"; peerId: string; position: Point | null }
type CanvasSocket = ActorSocket<CanvasMetadata, CanvasOutgoing>

// ## The Canvas actor

// The generics are the same three as in hello world:
// * `CanvasMetadata`: who is connecting. The backend sets it after checking auth, so the browser can't fake it.
// * `CanvasIncoming`: messages from a browser
// * `CanvasOutgoing`: messages to the browsers

// This is the representation of a Design Canvas. Each Canvas consists of a list of frames.
export class Canvas extends Actor<CanvasMetadata, CanvasIncoming, CanvasOutgoing> {
    // Every actor gets its own SQLite database (`this.db`). Here it's wrapped in Drizzle for typed queries.
    @Ephemeral
    #orm = drizzle(this.db, { schema })

    // A little cache for every frame. Useful for websockets updates pre save (ex: dragging, only save on drop)
    @Ephemeral
    #frames = new Map<string, Frame>()

    // The constructor runs each time the actor wakes up: migrate the database, then load the frames into memory.
    constructor(context: ActorContext) {
        super(context)
        migrate(this.db, migrations)
        for (const frame of this.db.exec<Frame>("SELECT id, html, x, y, width, height FROM frames")) {
            this.#frames.set(frame.id, frame)
        }
    }

    // ### RPC methods

    // The backend calls these directly, e.g. the MCP server: `actors.Canvas.get(canvasId).saveFrame(frame)`.
    // A change made over RPC is broadcast to every open browser, exactly like a change made in the browser.

    async getCanvas(): Promise<CanvasData> {
        return { frames: [...this.#frames.values()] }
    }

    async getFrame(id: string): Promise<Frame | null> {
        return this.#frames.get(id) ?? null
    }

    // Save to SQLite, then tell everyone. That's the whole sync engine.
    async saveFrame(frame: Frame): Promise<void> {
        this.#frames.set(frame.id, frame)
        await this.#orm.insert(schema.frames).values(frame).onConflictDoUpdate({ target: schema.frames.id, set: frame })
        this.broadcast({ type: "frame", frame })
    }

    async deleteFrame(id: string): Promise<void> {
        this.#frames.delete(id)
        await this.#orm.delete(schema.frames).where(eq(schema.frames.id, id))
        this.broadcast({ type: "frameDeleted", id })
    }

    // ### Browsers connect over WebSockets

    // Everytime someone connects via websocket, send down the current state of the canvas and who's here, and tell everyone else they joined
    async onConnect(socket: CanvasSocket): Promise<void> {
        const peers = await this.#peers()
        socket.send({ type: "canvas", ...(await this.getCanvas()), peers, selfId: socket.id })
        this.broadcast({ type: "presence", peers }, { except: socket })
    }

    async onDisconnect(): Promise<void> {
        this.broadcast({ type: "presence", peers: await this.#peers() })
    }

    // Presence comes straight from the live connections, so it can't drift even if an onDisconnect is missed
    async #peers(): Promise<Peer[]> {
        return (await this.getConnections()).map((socket) => ({ id: socket.id, ...socket.metadata }))
    }

    // Messages from the browser are validated with the same zod schemas the frontend uses (client/schemas).
    async onMessage(socket: CanvasSocket, message: CanvasIncoming): Promise<void> {
        const parsed = canvasClientMessageSchema.safeParse(message)
        if (!parsed.success) return
        switch (parsed.data.type) {
            case "saveFrame":
                return this.saveFrame(parsed.data.frame)
            // Drags happen many times a second, so moves only update the cache and the other browsers.
            // The browser sends a saveFrame on drop, which is what hits the database.
            case "moveFrame": {
                const { id, x, y } = parsed.data
                const frame = this.#frames.get(id)
                if (!frame) return
                this.#frames.set(id, { ...frame, x, y })
                return this.broadcast({ type: "frameMoved", id, x, y }, { except: socket })
            }
            case "deleteFrame":
                return this.deleteFrame(parsed.data.id)
            // Cursors are never stored: relay them to everyone else and forget them.
            case "cursor":
                return this.broadcast({ type: "cursor", peerId: socket.id, position: parsed.data.position }, { except: socket })
        }
    }
}

// That's it! One actor per canvas gives you storage, real-time sync, presence and cursors.
// Everything else (auth, the canvas list, sharing) lives in an ordinary backend: see client/backend.
