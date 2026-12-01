import type { CSSProperties } from "react";
import { cn } from "@/lib/utils";

/** A round profile picture, or the name's first letter when there isn't one. Decorative: label it nearby. */
export default function Avatar({ name, src, className, style }: { name: string; src: string | null; className?: string; style?: CSSProperties }) {
  return src ? (
    <img src={src} alt="" width={24} height={24} className={cn("size-6 rounded-full object-cover", className)} style={style} />
  ) : (
    <span aria-hidden className={cn("grid size-6 place-items-center rounded-full bg-muted text-xs font-medium", className)} style={style}>
      {name[0]?.toUpperCase()}
    </span>
  );
}
