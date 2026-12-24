"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

/** A row of mutually exclusive filters whose selected pill slides to the new choice. */
export function Segmented<T extends string>({
  label,
  options,
  value,
  onChange,
  className,
}: {
  label: string;
  options: readonly (readonly [T, string])[];
  value: T;
  onChange: (value: T) => void;
  className?: string;
}) {
  const listRef = useRef<HTMLDivElement>(null);
  const [thumb, setThumb] = useState<{ left: number; width: number } | null>(null);

  useLayoutEffect(() => {
    const list = listRef.current;
    if (!list) return;
    const measure = () => {
      const selected = list.querySelector<HTMLElement>('[aria-pressed="true"]');
      if (selected) setThumb({ left: selected.offsetLeft, width: selected.offsetWidth });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(list);
    return () => observer.disconnect();
  }, [value, options.length]);

  return (
    <div
      ref={listRef}
      role="group"
      aria-label={label}
      className={cn("relative flex w-fit max-w-full overflow-x-auto rounded-full bg-surface p-1 [scrollbar-width:none]", className)}
    >
      {thumb && (
        <span
          aria-hidden="true"
          className="absolute inset-y-1 left-0 rounded-full bg-primary transition-[transform,width] duration-500 ease-expo"
          style={{ width: thumb.width, transform: `translateX(${thumb.left}px)` }}
        />
      )}
      {options.map(([key, text]) => (
        <button
          key={key}
          type="button"
          aria-pressed={value === key}
          onClick={() => onChange(key)}
          className={cn(
            "relative min-h-10 shrink-0 cursor-pointer rounded-full px-4 text-sm font-semibold transition-colors duration-300",
            value === key ? "text-primary-foreground" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {text}
        </button>
      ))}
    </div>
  );
}
