import { createContext, use, useState, type ChangeEvent, type ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

/** The selected element's styles: computed from its stylesheets, and the inline ones edits write to. */
export type Styles = { computed: CSSStyleDeclaration; inline: CSSStyleDeclaration; set: (property: string, value: string) => void };
const StylesContext = createContext<Styles | null>(null);

export function StylesProvider({ styles, children }: { styles: Styles; children: ReactNode }) {
  return <StylesContext value={styles}>{children}</StylesContext>;
}

/** A property's value, preferring what's set inline, and whether it's set inline. */
function useStyle(property: string) {
  const { computed, inline, set } = use(StylesContext)!;
  const override = inline.getPropertyValue(property);
  return { value: override || computed.getPropertyValue(property), overridden: override !== "", set: (value: string) => set(property, value) };
}

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="grid gap-1.5 border-b px-4 py-3">
      <h3 className="mb-1 text-xs font-medium">{title}</h3>
      {children}
    </section>
  );
}

export function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[4.5rem_minmax(0,1fr)] items-center gap-2">
      <span className="truncate text-xs text-muted-foreground" title={label}>
        {label}
      </span>
      <div className="flex min-w-0 gap-1">{children}</div>
    </div>
  );
}

/** Values set inline on the element show in blue, so it's clear what this layer overrides. */
export function FieldBox({ prefix, overridden, children }: { prefix?: string; overridden?: boolean; children: ReactNode }) {
  return (
    <div
      className={cn(
        "flex h-7 min-w-0 flex-1 items-center gap-1.5 rounded-md bg-muted text-xs focus-within:ring-2 focus-within:ring-blue-500/40",
        prefix ? "px-2" : "px-1.5",
        overridden && "text-blue-600 dark:text-blue-400",
      )}
    >
      {prefix && <span className="shrink-0 text-muted-foreground">{prefix}</span>}
      {children}
    </div>
  );
}

/** Holds what's typed until it's committed, showing the live value otherwise. */
function useDraft(value: string, onCommit: (value: string) => void) {
  const [draft, setDraft] = useState<string | null>(null);
  function commit() {
    if (draft !== null && draft.trim() !== value) onCommit(draft.trim());
    setDraft(null);
  }
  const current = draft ?? value;
  return {
    current,
    commit,
    revert: () => setDraft(null),
    props: { value: current, onChange: (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setDraft(event.target.value), onBlur: commit },
  };
}

/** Adds `delta` to a CSS number like `12px` or `1.5`, or returns null if it isn't one. */
function nudge(value: string, delta: number): string | null {
  const match = /^(-?\d*\.?\d+)([a-z%]*)$/i.exec(value.trim());
  return match && `${Math.round((Number(match[1]) + delta) * 100) / 100}${match[2]}`;
}

/** Commits on Enter or blur, reverts on Escape, and steps numbers with the arrow keys (by 10 with Shift). */
export function TextInput({ label, value, onCommit, step = 1 }: { label: string; value: string; onCommit: (value: string) => void; step?: number }) {
  const draft = useDraft(value, onCommit);
  return (
    <input
      aria-label={label}
      title={label}
      spellCheck={false}
      {...draft.props}
      onKeyDown={(event) => {
        if (event.key === "Enter") draft.commit();
        if (event.key === "Escape") draft.revert();
        if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
        const next = nudge(draft.current, (event.key === "ArrowUp" ? step : -step) * (event.shiftKey ? 10 : 1));
        if (next === null) return;
        event.preventDefault();
        draft.revert();
        onCommit(next);
      }}
      className="h-full w-full min-w-0 bg-transparent outline-none"
    />
  );
}

/** Commits on blur or ⌘/Ctrl+Enter, so Enter can add lines. */
export function TextArea({ label, value, onCommit }: { label: string; value: string; onCommit: (value: string) => void }) {
  const draft = useDraft(value, onCommit);
  return (
    <textarea
      aria-label={label}
      {...draft.props}
      onKeyDown={(event) => {
        if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) draft.commit();
        if (event.key === "Escape") draft.revert();
      }}
      className="field-sizing-content min-h-14 w-full resize-none rounded-md bg-muted px-2 py-1.5 text-xs outline-none focus:ring-2 focus:ring-blue-500/40"
    />
  );
}

export function StyleInput({ property, prefix, label = property, step }: { property: string; prefix?: string; label?: string; step?: number }) {
  const { value, overridden, set } = useStyle(property);
  return (
    <FieldBox prefix={prefix} overridden={overridden}>
      <TextInput label={label} value={value} onCommit={set} step={step} />
    </FieldBox>
  );
}

export function StyleRow({ label, property, step }: { label: string; property: string; step?: number }) {
  return (
    <Row label={label}>
      <StyleInput property={property} label={label} step={step} />
    </Row>
  );
}

/** Shows the current value even when it isn't one of the options. */
export function SelectRow({ label, property, options }: { label: string; property: string; options: string[] }) {
  const { value, overridden, set } = useStyle(property);
  return (
    <Row label={label}>
      <FieldBox overridden={overridden}>
        <select aria-label={label} value={value} onChange={(event) => set(event.target.value)} className="h-full w-full min-w-0 bg-transparent outline-none">
          {(options.includes(value) ? options : [value, ...options]).map((option) => (
            <option key={option}>{option}</option>
          ))}
        </select>
      </FieldBox>
    </Row>
  );
}

/** `also` is another value that means the same, e.g. `start` for `left`. */
export type Segment = { value: string; label: string; icon: LucideIcon; also?: string };

export function SegmentedRow({ label, property, segments }: { label: string; property: string; segments: Segment[] }) {
  const { value, overridden, set } = useStyle(property);
  return (
    <Row label={label}>
      <div role="group" aria-label={label} className="flex h-7 flex-1 gap-0.5 rounded-md bg-muted p-0.5">
        {segments.map((segment) => {
          const active = segment.value === value || segment.also === value;
          return (
            <button
              key={segment.value}
              type="button"
              title={segment.label}
              aria-label={segment.label}
              aria-pressed={active}
              onClick={() => set(segment.value)}
              className={cn(
                "grid flex-1 place-items-center rounded-sm text-muted-foreground hover:text-foreground",
                active && "bg-background shadow-xs",
                active && (overridden ? "text-blue-600 dark:text-blue-400" : "text-foreground"),
              )}
            >
              <segment.icon className="size-3.5" />
            </button>
          );
        })}
      </div>
    </Row>
  );
}

export function ColorRow({ label, property }: { label: string; property: string }) {
  const { value, overridden, set } = useStyle(property);
  const color = normalizeColor(value);
  return (
    <Row label={label}>
      <FieldBox overridden={overridden}>
        <span
          className="relative size-4 shrink-0 overflow-hidden rounded-sm ring-1 ring-black/10 ring-inset"
          style={{ background: `linear-gradient(${color}, ${color}), repeating-conic-gradient(#ccc 0 25%, #fff 0 50%) 0 0 / 8px 8px` }}
        >
          <input
            type="color"
            aria-label={`${label} picker`}
            value={toHex(color)}
            onChange={(event) => set(event.target.value)}
            className="absolute inset-0 size-full cursor-pointer opacity-0"
          />
        </span>
        <TextInput label={label} value={overridden ? value : color} onCommit={set} />
      </FieldBox>
    </Row>
  );
}

let colorContext: CanvasRenderingContext2D | null | undefined;

/** Hex for opaque colors and rgba() for translucent ones, whatever format the browser computed them in. */
function normalizeColor(color: string): string {
  colorContext ??= document.createElement("canvas").getContext("2d");
  if (!colorContext || !CSS.supports("color", color)) return color;
  colorContext.fillStyle = "#000000";
  colorContext.fillStyle = color;
  return String(colorContext.fillStyle);
}

/** The color picker only takes #rrggbb, so translucent colors lose their alpha there. */
function toHex(color: string): string {
  if (/^#[\da-f]{6}$/i.test(color)) return color;
  const channels = /^rgba?\(([^)]+)\)$/.exec(color)?.[1].split(/[\s,/]+/).slice(0, 3).map(Number);
  if (!channels || channels.some(Number.isNaN)) return "#000000";
  return `#${channels.map((channel) => Math.round(channel).toString(16).padStart(2, "0")).join("")}`;
}
