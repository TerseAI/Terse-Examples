/** An element inside a frame, addressed by its child indexes from the frame's <body>. An empty path is the frame itself. */
export type LayerRef = { frameId: string; path: number[] };

export type LayerKind = "frame" | "text" | "image" | "box";

const hiddenTags = new Set(["script", "style", "template", "noscript", "link", "meta", "title", "base"]);
const imageTags = new Set(["img", "svg", "picture", "video", "canvas", "iframe"]);

export const frameTitle = (index: number) => `Frame ${index + 1}`;

export function sameLayer(a: LayerRef | null, b: LayerRef | null): boolean {
  return a?.frameId === b?.frameId && a?.path.join() === b?.path.join();
}

/** Whether `ancestor` contains `layer`, without being it. */
export function containsLayer(ancestor: LayerRef, layer: LayerRef): boolean {
  return ancestor.frameId === layer.frameId && ancestor.path.length < layer.path.length && ancestor.path.every((index, depth) => layer.path[depth] === index);
}

export function elementAt(body: Element, path: number[]): Element | null {
  let element: Element | undefined = body;
  for (const index of path) element = element?.children[index];
  return element ?? null;
}

/** The path to an element from its document's <body>. Anything inside an SVG counts as the SVG, since its insides aren't layers. */
export function pathOf(element: Element): number[] {
  let target = element;
  for (let svg = target.parentElement?.closest("svg"); svg; svg = svg.parentElement?.closest("svg")) target = svg;
  const path: number[] = [];
  for (; target.parentElement && target !== target.ownerDocument.body; target = target.parentElement) {
    path.unshift([...target.parentElement.children].indexOf(target));
  }
  return path;
}

/** The children that show up as layers, with their index among all children so their paths stay right. */
export function childLayers(element: Element): { element: Element; index: number }[] {
  if (imageTags.has(element.localName)) return [];
  return [...element.children].flatMap((child, index) => (hiddenTags.has(child.localName) ? [] : [{ element: child, index }]));
}

/** Names a layer the way a designer would: by its text, its alt text, or its id or class, falling back to its tag. */
export function describeLayer(element: Element): { kind: Exclude<LayerKind, "frame">; name: string } {
  if (imageTags.has(element.localName)) return { kind: "image", name: element.getAttribute("alt") || element.localName };
  const hasOwnText = [...element.childNodes].some((node) => node.nodeType === Node.TEXT_NODE && node.textContent?.trim());
  if (hasOwnText) return { kind: "text", name: element.textContent!.trim().replace(/\s+/g, " ") };
  return { kind: "box", name: element.id || element.classList[0] || element.localName };
}
