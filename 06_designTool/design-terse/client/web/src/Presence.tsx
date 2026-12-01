import { useViewportStore, ViewportPortal } from "@xyflow/react";
import Avatar from "@/Avatar";
import type { CanvasPeer } from "@/backend";

const colors = ["#3b82f6", "#ef4444", "#22c55e", "#f59e0b", "#a855f7", "#ec4899", "#14b8a6", "#f97316"];

/** A color per person that stays the same across tabs, reloads, and viewers. */
function peerColor(userId: string) {
  let hash = 0;
  for (const char of userId) hash = (hash * 31 + char.charCodeAt(0)) | 0;
  return colors[Math.abs(hash) % colors.length];
}

/** Everyone else on the canvas, one avatar per person even if they have it open twice. */
export function PresenceAvatars({ peers }: { peers: CanvasPeer[] }) {
  const people = [...new Map(peers.map((peer) => [peer.userId, peer])).values()];
  if (!people.length) return null;
  return (
    <ul aria-label="Also on this canvas" className="flex items-center -space-x-1">
      {people.map((person) => (
        <li key={person.userId} title={person.name}>
          <Avatar
            name={person.name}
            src={person.avatarUrl}
            className="size-7"
            style={{ boxShadow: `0 0 0 2px var(--background), 0 0 0 4px ${peerColor(person.userId)}` }}
          />
          <span className="sr-only">{person.name}</span>
        </li>
      ))}
    </ul>
  );
}

/** Other people's pointers, drawn in canvas coordinates but kept the same size on screen at any zoom. */
export function PeerCursors({ peers }: { peers: CanvasPeer[] }) {
  const zoom = useViewportStore((state) => state.transform[2]);
  return (
    <ViewportPortal>
      {peers.map(
        ({ id, userId, name, cursor }) =>
          cursor && (
            <div
              key={id}
              aria-hidden
              className="pointer-events-none absolute top-0 left-0 z-10 transition-transform duration-75 ease-linear motion-reduce:transition-none"
              style={{ transform: `translate(${cursor.x}px, ${cursor.y}px)` }}
            >
              <div className="relative origin-top-left" style={{ transform: `scale(${1 / zoom})` }}>
                <svg width="18" height="18" viewBox="0 0 18 18" className="drop-shadow-sm">
                  <path d="M2 1.5v13.5l3.8-3.6 2.6 5.6 2.4-1.1-2.6-5.5h5.3z" fill={peerColor(userId)} stroke="white" strokeWidth="1.25" strokeLinejoin="round" />
                </svg>
                <span
                  className="absolute top-4 left-3.5 rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap text-white"
                  style={{ backgroundColor: peerColor(userId) }}
                >
                  {name}
                </span>
              </div>
            </div>
          ),
      )}
    </ViewportPortal>
  );
}
