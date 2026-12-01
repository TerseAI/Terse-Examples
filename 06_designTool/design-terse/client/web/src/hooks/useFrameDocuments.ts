import { useSyncExternalStore } from "react";

const documents = new Map<string, Document>();
const listeners = new Set<() => void>();
let version = 0;

/** Records that a frame's live document rendered, or went away with null, so anything measuring it updates. */
export function frameRendered(frameId: string, doc: Document | null) {
  if (doc) documents.set(frameId, doc);
  else documents.delete(frameId);
  version++;
  for (const listener of listeners) listener();
}

export function getFrameDocument(frameId: string): Document | null {
  return documents.get(frameId) ?? null;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Looks up the live document in a frame's iframe, re-rendering whenever any frame renders. */
export function useFrameDocuments(): typeof getFrameDocument {
  useSyncExternalStore(subscribe, () => version);
  return getFrameDocument;
}
