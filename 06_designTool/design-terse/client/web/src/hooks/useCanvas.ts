import { useEffect, useRef, useState } from "react";
import { openCanvas, type CanvasConnection, type CanvasPeer, type CanvasStatus } from "@/backend";
import { editHtml } from "@/lib/html";
import type { LayerRef } from "@/lib/layers";
import { nextFramePosition, type Canvas, type Frame, type Point } from "@design-terse/schemas";

const blankHtml = "<!doctype html><html><body></body></html>";

/** Connects to a canvas, keeps its frames and the people on it live, and adds and edits frames. */
export function useCanvas(id: string) {
  const [canvas, setCanvas] = useState<Canvas | null>(null);
  const [frames, setFrames] = useState<Frame[] | null>(null);
  const [peers, setPeers] = useState<CanvasPeer[]>([]);
  const [status, setStatus] = useState<CanvasStatus>("loading");
  const [attempt, setAttempt] = useState(0);
  const connection = useRef<CanvasConnection | null>(null);

  useEffect(() => {
    const opened = openCanvas(id, { canvas: setCanvas, frames: setFrames, peers: setPeers, status: setStatus });
    connection.current = opened;
    return opened.close;
  }, [id, attempt]);

  function reconnect() {
    setStatus("loading");
    setAttempt((a) => a + 1);
  }

  /** Adds a blank frame to the right of the existing ones and returns it. */
  function addFrame(size: { width: number; height: number }): Frame {
    const frame: Frame = { id: crypto.randomUUID(), html: blankHtml, ...nextFramePosition(frames ?? []), ...size };
    connection.current?.saveFrame(frame);
    return frame;
  }

  /** Shows a frame's position to others while it's dragged, without saving it. */
  function dragFrame(id: string, position: { x: number; y: number }) {
    connection.current?.moveFrame(id, position);
  }

  /** Saves changes to a frame, e.g. its position when it's dropped. Skips the save if nothing changed. */
  function updateFrame(id: string, changes: Partial<Omit<Frame, "id">>) {
    const frame = frames?.find((f) => f.id === id);
    if (!frame) return;
    const next = { ...frame, ...changes };
    if ((Object.keys(changes) as (keyof Frame)[]).some((key) => next[key] !== frame[key])) connection.current?.saveFrame(next);
  }

  /** Edits one element of a frame's HTML, e.g. to restyle or remove it. */
  function editLayer({ frameId, path }: LayerRef, edit: (element: Element) => void) {
    const frame = frames?.find((f) => f.id === frameId);
    if (frame) updateFrame(frameId, { html: editHtml(frame.html, path, edit) });
  }

  function deleteFrame(id: string) {
    connection.current?.deleteFrame(id);
  }

  /** Shows this pointer to everyone else, in canvas coordinates; null when it leaves the canvas. */
  function moveCursor(position: Point | null) {
    connection.current?.moveCursor(position);
  }

  return { canvas, frames, peers, status, reconnect, addFrame, dragFrame, updateFrame, editLayer, deleteFrame, moveCursor };
}
