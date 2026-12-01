import { useLayoutEffect, useState } from "react";
import { useViewportStore, type NodeProps } from "@xyflow/react";
import { frameRendered, useFrameDocuments } from "@/hooks/useFrameDocuments";
import type { FrameNode } from "@/hooks/useFrameNodes";
import { syncDocument } from "@/lib/html";
import { elementAt } from "@/lib/layers";

type Box = { x: number; y: number; width: number; height: number };

/** A frame on the canvas: its HTML rendered live, its name above it, and outlines around the hovered and selected layers. */
export default function FrameView({ id, data, width = 0, height = 0 }: NodeProps<FrameNode>) {
  const zoom = useViewportStore((state) => state.transform[2]);
  const [initialHtml] = useState(data.html);
  const [doc, setDoc] = useState<Document | null>(null);
  useFrameDocuments();

  useLayoutEffect(() => {
    if (!doc) return;
    syncDocument(doc, data.html);
    frameRendered(id, doc);
  }, [id, doc, data.html]);
  useLayoutEffect(() => () => frameRendered(id, null), [id]);

  /** The layer's box in the frame; the whole frame for the frame itself. */
  function boxOf(path: number[]): Box | null {
    if (!path.length) return { x: 0, y: 0, width, height };
    const element = doc && elementAt(doc.body, path);
    return element ? element.getBoundingClientRect() : null;
  }
  const hovered = data.hovered && boxOf(data.hovered);
  const selected = data.selected && boxOf(data.selected);

  return (
    <>
      <div
        className={`absolute bottom-full left-0 origin-bottom-left pb-1 text-xs whitespace-nowrap ${data.selected?.length === 0 ? "text-blue-500" : "text-muted-foreground"}`}
        style={{ transform: `scale(${1 / zoom})` }}
      >
        {data.title}
      </div>
      <iframe
        title={data.title}
        srcDoc={initialHtml}
        // Lets the canvas reach in to hit-test and measure layers. Only safe while scripts stay disabled.
        sandbox="allow-same-origin"
        onLoad={(event) => setDoc(event.currentTarget.contentDocument)}
        className="pointer-events-none size-full bg-white"
      />
      {hovered && <Outline box={hovered} zoom={zoom} />}
      {selected && <Outline box={selected} zoom={zoom} selected />}
    </>
  );
}

/** Divided by zoom so the outline and size label stay the same size on screen at any zoom level. */
function Outline({ box, zoom, selected }: { box: Box; zoom: number; selected?: boolean }) {
  return (
    <div
      className="pointer-events-none absolute outline-solid outline-blue-500"
      style={{ left: box.x, top: box.y, width: box.width, height: box.height, outlineWidth: (selected ? 2 : 1) / zoom }}
    >
      {selected && (
        <span
          className="absolute top-full left-1/2 origin-top rounded-sm bg-blue-500 px-1 py-px text-[11px] whitespace-nowrap text-white tabular-nums"
          style={{ transform: `translateX(-50%) translateY(${6 / zoom}px) scale(${1 / zoom})` }}
        >
          {Math.round(box.width)} × {Math.round(box.height)}
        </span>
      )}
    </div>
  );
}
