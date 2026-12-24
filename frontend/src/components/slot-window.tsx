"use client";

import Image from "next/image";
import { useRef, type ReactNode } from "react";
import { cn } from "@/lib/utils";

export type SlotTile = { area: string; kind: "photo" | "booked" | "live" };

/** Tall layout: four clinic columns, twelve half-hour rows. Every cell of the 4 × 12 grid is covered once. */
const TILES: SlotTile[] = [
  { area: "[grid-area:1/1/4/2]", kind: "booked" },
  { area: "[grid-area:4/1/10/2]", kind: "photo" },
  { area: "[grid-area:1/2/6/3]", kind: "photo" },
  { area: "[grid-area:6/2/10/3]", kind: "photo" },
  { area: "[grid-area:1/3/9/4]", kind: "photo" },
  { area: "[grid-area:9/3/13/4]", kind: "photo" },
  { area: "[grid-area:1/4/3/5]", kind: "booked" },
  { area: "[grid-area:3/4/11/5]", kind: "photo" },
  { area: "[grid-area:11/4/13/5]", kind: "booked" },
  { area: "[grid-area:10/1/13/3]", kind: "live" },
];

/**
 * A photograph seen through the clinic's appointment grid. On load the booked slots open one after another;
 * the photo then shifts a little behind the grid as the pointer moves. Sits on an ocean-blue ground.
 */
export function SlotWindow({
  src,
  alt,
  sizes,
  className,
  imageClassName,
  children,
}: {
  src: string;
  alt: string;
  sizes: string;
  className?: string;
  imageClassName?: string;
  /** Content of the one bright slot. */
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);

  return (
    <div
      ref={ref}
      onPointerMove={(event) => {
        const node = ref.current;
        if (!node || event.pointerType !== "mouse") return;
        const rect = node.getBoundingClientRect();
        node.style.setProperty("--mx", String((event.clientX - rect.left) / rect.width - 0.5));
        node.style.setProperty("--my", String((event.clientY - rect.top) / rect.height - 0.5));
      }}
      onPointerLeave={() => {
        ref.current?.style.setProperty("--mx", "0");
        ref.current?.style.setProperty("--my", "0");
      }}
      className={cn("relative isolate grid grid-cols-[1fr_0.86fr_1.4fr_0.8fr] grid-rows-[repeat(12,minmax(0,1fr))] overflow-hidden bg-primary", className)}
    >
      <div className="slot-window-photo absolute -inset-5 -z-10">
        <Image src={src} alt={alt} fill priority sizes={sizes} className={cn("photo-drift-hero object-cover", imageClassName)} />
      </div>
      {TILES.map((tile, index) => (
        <div key={tile.area} className={cn("relative -m-px overflow-hidden p-1 sm:p-[5px]", tile.area)}>
          {/* The oversized shadow paints the gutters, so each slot is a rounded hole in the panel. */}
          <div
            className={cn(
              "relative h-full overflow-hidden rounded-xl shadow-[0_0_0_28px_hsl(var(--primary))] sm:rounded-2xl",
              tile.kind === "booked" && "bg-[#0d4c7a]",
              tile.kind === "live" && "bg-[#4bbedd]",
            )}
          >
            {tile.kind === "photo" && (
              <span
                aria-hidden="true"
                className="slot-cover absolute inset-0 bg-[#0d4c7a]"
                style={{ "--i": index } as React.CSSProperties}
              />
            )}
            {tile.kind === "live" && children}
          </div>
        </div>
      ))}
    </div>
  );
}
