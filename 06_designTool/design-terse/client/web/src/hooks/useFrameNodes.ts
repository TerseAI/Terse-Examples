import { useState } from "react";
import type { Node, OnNodeDrag, OnNodesChange, XYPosition } from "@xyflow/react";
import type { Frame } from "@design-terse/schemas";
import { frameTitle, sameLayer, type LayerRef } from "@/lib/layers";

/** `selected` and `hovered` are the paths of the frame's selected and hovered layers, if they're in this frame. */
export type FrameNode = Node<{ html: string; title: string; selected: number[] | null; hovered: number[] | null }, "frame">;

type MoveHandler = (id: string, position: XYPosition) => void;

/**
 * Turns frames into React Flow nodes, marking the selected and hovered layers.
 * Follows the frame being dragged, calling drag as it moves and drop when it's let go.
 */
export function useFrameNodes(
  frames: Frame[] | null,
  { selection, hover }: { selection: LayerRef | null; hover: LayerRef | null },
  on: { drag: MoveHandler; drop: MoveHandler },
) {
  const [dragging, setDragging] = useState<{ id: string; position: XYPosition } | null>(null);
  const shownHover = sameLayer(hover, selection) ? null : hover;

  const nodes: FrameNode[] | undefined = frames?.map((frame, index) => ({
    id: frame.id,
    type: "frame",
    position: dragging?.id === frame.id ? dragging.position : { x: frame.x, y: frame.y },
    width: frame.width,
    height: frame.height,
    data: {
      html: frame.html,
      title: frameTitle(index),
      selected: selection?.frameId === frame.id ? selection.path : null,
      hovered: shownHover?.frameId === frame.id ? shownHover.path : null,
    },
  }));

  const onNodesChange: OnNodesChange<FrameNode> = (changes) => {
    for (const change of changes) {
      if (change.type !== "position" || !change.position) continue;
      setDragging({ id: change.id, position: change.position });
      on.drag(change.id, change.position);
    }
  };

  const onNodeDragStop: OnNodeDrag<FrameNode> = (_event, node) => {
    on.drop(node.id, node.position);
    setDragging(null);
  };

  return { nodes, onNodesChange, onNodeDragStop };
}
