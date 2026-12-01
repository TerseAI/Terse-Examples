import { elementAt } from "@/lib/layers";

export function parseHtml(html: string): Document {
  return new DOMParser().parseFromString(html, "text/html");
}

function serializeHtml(doc: Document): string {
  const doctype = doc.doctype ? new XMLSerializer().serializeToString(doc.doctype) : "";
  return doctype + doc.documentElement.outerHTML;
}

/** Returns the HTML with `edit` applied to the element at `path`, or the same HTML if that changed nothing or the element is gone. */
export function editHtml(html: string, path: number[], edit: (element: Element) => void): string {
  const doc = parseHtml(html);
  const element = elementAt(doc.body, path);
  if (!element) return html;
  const before = serializeHtml(doc);
  edit(element);
  const after = serializeHtml(doc);
  return after === before ? html : after;
}

/** Sets an inline style, or removes it when `value` is empty so the stylesheet's value shows through again. */
export function setStyle(element: Element, property: string, value: string) {
  const { style } = element as HTMLElement;
  if (value) style.setProperty(property, value);
  else style.removeProperty(property);
  if (!style.length) element.removeAttribute("style");
}

/** Updates a live document to match the HTML, touching only what differs so the frame doesn't flicker or reload its fonts and images. */
export function syncDocument(doc: Document, html: string) {
  morph(doc, doc.documentElement, parseHtml(html).documentElement);
}

function morph(doc: Document, live: Node, next: Node) {
  if (live.nodeName !== next.nodeName) {
    live.parentNode?.replaceChild(doc.importNode(next, true), live);
    return;
  }
  if (isElement(live) && isElement(next)) {
    for (const { name } of [...live.attributes]) if (!next.hasAttribute(name)) live.removeAttribute(name);
    for (const { name, value } of next.attributes) if (live.getAttribute(name) !== value) live.setAttribute(name, value);
  } else if (live.nodeValue !== next.nodeValue) {
    live.nodeValue = next.nodeValue;
  }
  const liveChildren = [...live.childNodes];
  next.childNodes.forEach((child, index) => {
    if (liveChildren[index]) morph(doc, liveChildren[index], child);
    else live.appendChild(doc.importNode(child, true));
  });
  for (const extra of liveChildren.slice(next.childNodes.length)) extra.remove();
}

// The live document belongs to the iframe's window, so `instanceof Element` would be false for its nodes.
function isElement(node: Node): node is Element {
  return node.nodeType === Node.ELEMENT_NODE;
}
