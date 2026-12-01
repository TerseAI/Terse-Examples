import { createContext, use, useEffect, useMemo, useRef, useState } from "react";
import { ChevronRightIcon, FrameIcon, ImageIcon, SquareIcon, TypeIcon } from "lucide-react";
import type { Frame } from "@design-terse/schemas";
import { parseHtml } from "@/lib/html";
import { childLayers, containsLayer, describeLayer, frameTitle, sameLayer, type LayerKind, type LayerRef } from "@/lib/layers";
import { cn } from "@/lib/utils";

const icons: Record<LayerKind, typeof FrameIcon> = { frame: FrameIcon, text: TypeIcon, image: ImageIcon, box: SquareIcon };

type Tree = {
  selection: LayerRef | null;
  hover: LayerRef | null;
  isOpen: (layer: LayerRef) => boolean;
  setOpen: (layer: LayerRef, open: boolean) => void;
  onSelect: (layer: LayerRef) => void;
  onHover: (layer: LayerRef | null) => void;
};
const TreeContext = createContext<Tree | null>(null);

const keyOf = ({ frameId, path }: LayerRef) => `${frameId}/${path.join(".")}`;

/** Every frame's element tree. Frames start open, and selecting a layer opens everything above it. */
export default function LayersPanel({
  frames,
  selection,
  hover,
  onSelect,
  onHover,
}: {
  frames: Frame[];
  selection: LayerRef | null;
  hover: LayerRef | null;
  onSelect: (layer: LayerRef) => void;
  onHover: (layer: LayerRef | null) => void;
}) {
  const [toggled, setToggled] = useState<ReadonlyMap<string, boolean>>(new Map());
  const [revealed, setRevealed] = useState(selection);
  if (!sameLayer(revealed, selection)) {
    setRevealed(selection);
    if (selection) {
      const next = new Map(toggled);
      for (let depth = 0; depth < selection.path.length; depth++) next.delete(keyOf({ ...selection, path: selection.path.slice(0, depth) }));
      setToggled(next);
    }
  }

  const tree: Tree = {
    selection,
    hover,
    isOpen: (layer) => toggled.get(keyOf(layer)) ?? (!layer.path.length || (!!selection && containsLayer(layer, selection))),
    setOpen: (layer, open) => setToggled(new Map(toggled).set(keyOf(layer), open)),
    onSelect,
    onHover,
  };

  return (
    <aside aria-label="Layers" className="hidden w-60 shrink-0 flex-col overflow-y-auto border-r bg-background lg:flex">
      <h2 className="px-4 pt-3 pb-2 text-xs font-medium text-muted-foreground">Layers</h2>
      <TreeContext value={tree}>
        <ul role="tree" aria-label="Layers" className="pb-3" onPointerLeave={() => onHover(null)}>
          {frames.map((frame, index) => (
            <FrameLayers key={frame.id} frame={frame} title={frameTitle(index)} />
          ))}
        </ul>
      </TreeContext>
    </aside>
  );
}

function FrameLayers({ frame, title }: { frame: Frame; title: string }) {
  const body = useMemo(() => parseHtml(frame.html).body, [frame.html]);
  return <LayerItem layer={{ frameId: frame.id, path: [] }} element={body} kind="frame" name={title} />;
}

function LayerItem({ layer, element, kind, name }: { layer: LayerRef; element: Element; kind: LayerKind; name: string }) {
  const tree = use(TreeContext)!;
  const children = childLayers(element);
  const open = children.length > 0 && tree.isOpen(layer);
  const selected = sameLayer(layer, tree.selection);
  const Icon = icons[kind];
  const row = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (selected) row.current?.scrollIntoView({ block: "nearest" });
  }, [selected]);

  return (
    <li role="treeitem" aria-selected={selected} aria-expanded={children.length ? open : undefined}>
      <div
        ref={row}
        onPointerEnter={() => tree.onHover(layer)}
        className={cn(
          "flex h-7 items-center gap-1 pr-2 text-xs",
          selected ? "bg-blue-500/15 text-blue-700 dark:text-blue-300" : sameLayer(layer, tree.hover) && "bg-muted",
          kind === "frame" && "font-medium",
        )}
        style={{ paddingLeft: 8 + layer.path.length * 12 }}
      >
        {children.length ? (
          <button
            type="button"
            aria-label={open ? "Collapse" : "Expand"}
            onClick={() => tree.setOpen(layer, !open)}
            className="grid size-4 shrink-0 place-items-center rounded-sm text-muted-foreground hover:text-foreground"
          >
            <ChevronRightIcon className={cn("size-3 transition-transform", open && "rotate-90")} />
          </button>
        ) : (
          <span className="size-4 shrink-0" />
        )}
        <button type="button" onClick={() => tree.onSelect(layer)} className="flex h-full min-w-0 flex-1 items-center gap-1.5 text-left">
          <Icon className="size-3.5 shrink-0 opacity-60" />
          <span className="truncate">{name}</span>
          {kind !== "frame" && name !== element.localName && <span className="ml-auto shrink-0 text-muted-foreground">{element.localName}</span>}
        </button>
      </div>
      {open && (
        <ul role="group">
          {children.map((child) => (
            <LayerItem key={child.index} layer={{ ...layer, path: [...layer.path, child.index] }} element={child.element} {...describeLayer(child.element)} />
          ))}
        </ul>
      )}
    </li>
  );
}
