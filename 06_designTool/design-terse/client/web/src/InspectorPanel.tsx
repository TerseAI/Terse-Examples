import {
  ArrowDownIcon,
  ArrowRightIcon,
  ArrowUpIcon,
  FrameIcon,
  ImageIcon,
  SquareIcon,
  TextAlignCenterIcon,
  TextAlignEndIcon,
  TextAlignJustifyIcon,
  TextAlignStartIcon,
  Trash2Icon,
  TypeIcon,
} from "lucide-react";
import type { Frame } from "@design-terse/schemas";
import { Button } from "@/components/ui/button";
import { useFrameDocuments } from "@/hooks/useFrameDocuments";
import { setStyle } from "@/lib/html";
import { describeLayer, elementAt, frameTitle, type LayerKind, type LayerRef } from "@/lib/layers";
import {
  ColorRow,
  FieldBox,
  Row,
  Section,
  SegmentedRow,
  SelectRow,
  StyleInput,
  StyleRow,
  StylesProvider,
  TextArea,
  TextInput,
  type Segment,
  type Styles,
} from "@/PropertyFields";

const icons: Record<LayerKind, typeof FrameIcon> = { frame: FrameIcon, text: TypeIcon, image: ImageIcon, box: SquareIcon };
const displays = ["block", "flex", "grid", "inline", "inline-block", "inline-flex", "none"];
const justifications = ["normal", "flex-start", "center", "flex-end", "space-between", "space-around", "space-evenly"];
const alignments = ["normal", "stretch", "flex-start", "center", "flex-end", "baseline"];
const weights = ["100", "200", "300", "400", "500", "600", "700", "800", "900"];
const borderStyles = ["none", "solid", "dashed", "dotted", "double"];
const sides = ["top", "right", "bottom", "left"];
const directions: Segment[] = [
  { value: "row", label: "Row", icon: ArrowRightIcon },
  { value: "column", label: "Column", icon: ArrowDownIcon },
];
const textAligns: Segment[] = [
  { value: "left", label: "Left", icon: TextAlignStartIcon, also: "start" },
  { value: "center", label: "Center", icon: TextAlignCenterIcon },
  { value: "right", label: "Right", icon: TextAlignEndIcon, also: "end" },
  { value: "justify", label: "Justify", icon: TextAlignJustifyIcon },
];

type Props = {
  frames: Frame[];
  selection: LayerRef | null;
  onEdit: (layer: LayerRef, edit: (element: Element) => void) => void;
  onUpdateFrame: (id: string, changes: Partial<Omit<Frame, "id">>) => void;
  onSelect: (layer: LayerRef) => void;
  onDelete: (layer: LayerRef) => void;
};

/** The selected layer's properties, read from the live frame and written back to its HTML. */
export default function InspectorPanel({ frames, selection, ...actions }: Props) {
  const getDocument = useFrameDocuments();
  const frameIndex = frames.findIndex((frame) => frame.id === selection?.frameId);
  const body = selection && getDocument(selection.frameId)?.body;
  const element = selection && body ? elementAt(body, selection.path) : null;

  return (
    <aside aria-label="Design" className="hidden w-72 shrink-0 flex-col overflow-y-auto border-l bg-background lg:flex">
      {selection && element && frameIndex >= 0 ? (
        <LayerProperties
          key={`${selection.frameId}/${selection.path.join(".")}`}
          layer={selection}
          element={element}
          frame={frames[frameIndex]}
          title={frameTitle(frameIndex)}
          {...actions}
        />
      ) : (
        <p className="p-4 text-xs text-muted-foreground">Select a layer on the canvas or in Layers to see its properties.</p>
      )}
    </aside>
  );
}

function LayerProperties({
  layer,
  element,
  frame,
  title,
  onEdit,
  onUpdateFrame,
  onSelect,
  onDelete,
}: Omit<Props, "frames" | "selection"> & { layer: LayerRef; element: Element; frame: Frame; title: string }) {
  const computed = element.ownerDocument.defaultView?.getComputedStyle(element);
  if (!computed) return null;
  const edit = (change: (element: Element) => void) => onEdit(layer, change);
  const styles: Styles = { computed, inline: (element as HTMLElement).style, set: (property, value) => edit((el) => setStyle(el, property, value)) };

  const isFrame = !layer.path.length;
  const { kind, name } = isFrame ? { kind: "frame" as const, name: title } : describeLayer(element);
  const Icon = icons[kind];
  const isFlex = computed.display.includes("flex");
  const isGrid = computed.display.includes("grid");
  const text = element.textContent?.trim() ?? "";
  function resizeFrame(side: "width" | "height", value: string) {
    const size = Number(value);
    if (size > 0) onUpdateFrame(frame.id, side === "width" ? { width: size } : { height: size });
  }

  return (
    <StylesProvider styles={styles}>
      <header className="flex h-11 shrink-0 items-center gap-1.5 border-b pr-2 pl-4">
        <Icon className="size-3.5 shrink-0 opacity-60" />
        <h2 className="min-w-0 truncate text-xs font-medium">{name}</h2>
        {!isFrame && <span className="shrink-0 text-xs text-muted-foreground">{element.localName}</span>}
        <div className="ml-auto flex shrink-0">
          {!isFrame && (
            <Button variant="ghost" size="icon-sm" aria-label="Select Parent" title="Select Parent (Esc)" onClick={() => onSelect({ ...layer, path: layer.path.slice(0, -1) })}>
              <ArrowUpIcon />
            </Button>
          )}
          <Button variant="ghost" size="icon-sm" aria-label={isFrame ? "Delete Frame" : "Delete Layer"} title="Delete (⌫)" onClick={() => onDelete(layer)}>
            <Trash2Icon />
          </Button>
        </div>
      </header>

      {isFrame && (
        <Section title="Frame">
          <Row label="Size">
            <FieldBox prefix="W">
              <TextInput label="Frame width" value={String(frame.width)} onCommit={(value) => resizeFrame("width", value)} />
            </FieldBox>
            <FieldBox prefix="H">
              <TextInput label="Frame height" value={String(frame.height)} onCommit={(value) => resizeFrame("height", value)} />
            </FieldBox>
          </Row>
        </Section>
      )}

      {!element.children.length && text && (
        <Section title="Text">
          <TextArea label="Text" value={text} onCommit={(value) => edit((el) => (el.textContent = value))} />
        </Section>
      )}

      <Section title="Layout">
        <SelectRow label="Display" property="display" options={displays} />
        {isFlex && (
          <>
            <SegmentedRow label="Direction" property="flex-direction" segments={directions} />
            <SelectRow label="Justify" property="justify-content" options={justifications} />
            <SelectRow label="Align" property="align-items" options={alignments} />
            <SelectRow label="Wrap" property="flex-wrap" options={["nowrap", "wrap"]} />
          </>
        )}
        {isGrid && <StyleRow label="Columns" property="grid-template-columns" />}
        {(isFlex || isGrid) && <StyleRow label="Gap" property="gap" />}
        <Row label="Size">
          <StyleInput prefix="W" property="width" />
          <StyleInput prefix="H" property="height" />
        </Row>
        <Row label="Padding">
          {sides.map((side) => (
            <StyleInput key={side} property={`padding-${side}`} />
          ))}
        </Row>
        <Row label="Margin">
          {sides.map((side) => (
            <StyleInput key={side} property={`margin-${side}`} />
          ))}
        </Row>
      </Section>

      {text && (
        <Section title="Typography">
          <StyleRow label="Font" property="font-family" />
          <StyleRow label="Size" property="font-size" />
          <SelectRow label="Weight" property="font-weight" options={weights} />
          <StyleRow label="Line height" property="line-height" step={0.1} />
          <StyleRow label="Tracking" property="letter-spacing" step={0.1} />
          <SegmentedRow label="Align" property="text-align" segments={textAligns} />
          <ColorRow label="Color" property="color" />
        </Section>
      )}

      <Section title="Fill">
        <ColorRow label="Background" property="background-color" />
      </Section>

      <Section title="Border">
        <StyleRow label="Radius" property="border-radius" />
        <StyleRow label="Width" property="border-width" />
        <SelectRow label="Style" property="border-style" options={borderStyles} />
        <ColorRow label="Color" property="border-color" />
      </Section>

      <Section title="Effects">
        <StyleRow label="Opacity" property="opacity" step={0.1} />
        <StyleRow label="Shadow" property="box-shadow" />
      </Section>

      <Section title="Attributes">
        {[...element.attributes].map(({ name, value }) => (
          <Row key={name} label={name}>
            <FieldBox>
              <TextInput label={name} value={value} onCommit={(next) => edit((el) => (next ? el.setAttribute(name, next) : el.removeAttribute(name)))} />
            </FieldBox>
          </Row>
        ))}
        {!element.attributes.length && <p className="text-xs text-muted-foreground">None</p>}
      </Section>
    </StylesProvider>
  );
}
