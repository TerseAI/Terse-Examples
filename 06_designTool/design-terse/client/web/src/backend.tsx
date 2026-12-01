import axios, { isAxiosError } from "axios";
import {
    canvasSchema,
    canvasServerMessageSchema,
    type Canvas,
    type CanvasClientMessage,
    type Frame,
    type Peer,
    type Point,
} from "@design-terse/schemas";

export const backendUrl = "http://localhost:3000";

const backend = axios.create({
    baseURL: backendUrl,
    withCredentials: true,
});

export default backend;

export type CanvasStatus = "loading" | "open" | "closed" | "not-found" | "failed";

/** Someone else on the canvas, and where their pointer is (null when it's off the canvas). */
export type CanvasPeer = Peer & { cursor: Point | null };

export type CanvasConnection = {
    saveFrame: (frame: Frame) => void;
    /** Shares a live drag position with everyone else on the canvas. Doesn't save. */
    moveFrame: (id: string, position: Point) => void;
    deleteFrame: (id: string) => void;
    /** Shares this pointer's position with everyone else; null when it leaves the canvas. */
    moveCursor: (position: Point | null) => void;
    close: () => void;
};

const liveInterval = 50;

/** Loads a canvas and keeps its frames and the people on it in sync with the actor. */
export function openCanvas(
    id: string,
    on: {
        canvas: (canvas: Canvas) => void;
        frames: (frames: Frame[]) => void;
        peers: (peers: CanvasPeer[]) => void;
        status: (status: CanvasStatus) => void;
    },
): CanvasConnection {
    let socket: WebSocket | undefined;
    let closed = false;
    let frames: Frame[] = [];
    let peers: CanvasPeer[] = [];
    let selfId = "";
    const send = (message: CanvasClientMessage) => {
        if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
    };
    const setFrames = (next: Frame[]) => on.frames((frames = next));
    const setPeers = (next: Peer[]) =>
        on.peers(
            (peers = next
                .filter((p) => p.id !== selfId)
                .map((p) => ({ ...p, cursor: peers.find((q) => q.id === p.id)?.cursor ?? null }))),
        );

    backend
        .get(`/canvases/${id}`)
        .then((res) => {
            if (closed) return;
            on.canvas(canvasSchema.parse(res.data.canvas));
            socket = new WebSocket(res.data.websocketUrl);
            socket.onopen = () => on.status("open");
            socket.onclose = () => {
                setPeers([]);
                on.status("closed");
            };
            socket.onmessage = (event) => {
                const message = canvasServerMessageSchema.parse(JSON.parse(event.data));
                switch (message.type) {
                    case "canvas":
                        selfId = message.selfId;
                        setFrames(message.frames);
                        return setPeers(message.peers);
                    case "frame":
                        return setFrames(upsert(frames, message.frame));
                    case "frameMoved":
                        return setFrames(frames.map((f) => (f.id === message.id ? { ...f, x: message.x, y: message.y } : f)));
                    case "frameDeleted":
                        return setFrames(frames.filter((f) => f.id !== message.id));
                    case "presence":
                        return setPeers(message.peers);
                    case "cursor":
                        return on.peers((peers = peers.map((p) => (p.id === message.peerId ? { ...p, cursor: message.position } : p))));
                }
            };
        })
        .catch((error) => {
            if (!closed) on.status(isAxiosError(error) && error.response?.status === 404 ? "not-found" : "failed");
        });
    return {
        saveFrame: (frame) => {
            setFrames(upsert(frames, frame));
            send({ type: "saveFrame", frame });
        },
        moveFrame: throttle((id: string, position: Point) => send({ type: "moveFrame", id, ...position })),
        deleteFrame: (id) => {
            setFrames(frames.filter((f) => f.id !== id));
            send({ type: "deleteFrame", id });
        },
        moveCursor: throttle((position: Point | null) => send({ type: "cursor", position })),
        close: () => {
            closed = true;
            if (socket) socket.onclose = null;
            socket?.close();
        },
    };
}

function upsert(frames: Frame[], frame: Frame): Frame[] {
    return frames.some((f) => f.id === frame.id) ? frames.map((f) => (f.id === frame.id ? frame : f)) : [...frames, frame];
}

/** Calls `fn` at most every `liveInterval`ms, always finishing with the latest arguments so the last position isn't dropped. */
function throttle<Args extends unknown[]>(fn: (...args: Args) => void): (...args: Args) => void {
    let last = 0;
    let latest: Args;
    let timer: ReturnType<typeof setTimeout> | undefined;
    return (...args) => {
        latest = args;
        const wait = last + liveInterval - performance.now();
        if (wait <= 0) {
            clearTimeout(timer);
            timer = undefined;
            last = performance.now();
            fn(...args);
        } else {
            timer ??= setTimeout(() => {
                timer = undefined;
                last = performance.now();
                fn(...latest);
            }, wait);
        }
    };
}
