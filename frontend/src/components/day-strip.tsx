"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { addDaysIso, clinicTodayIso, formatDayMonth, formatLongDay, formatWeekdayShort } from "@/lib/format";
import { cn } from "@/lib/utils";

/** A week of days with how many visits each holds. Moving a week keeps the same weekday selected. */
export function DayStrip({ day, onChange, counts }: { day: string; onChange: (day: string) => void; counts: Map<string, number> }) {
  const today = clinicTodayIso();
  // Weeks are counted from today, so the first view is always "today and the six days after".
  const offset = Math.round((Date.parse(day) - Date.parse(today)) / 86_400_000);
  const start = addDaysIso(today, Math.floor(offset / 7) * 7);
  const days = Array.from({ length: 7 }, (_, i) => addDaysIso(start, i));
  const most = Math.max(4, ...days.map((d) => counts.get(d) ?? 0));
  const arrow =
    "grid size-11 cursor-pointer place-items-center rounded-full bg-surface text-foreground transition-colors duration-300 hover:bg-primary hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2";

  return (
    <div>
      <div className="flex items-center justify-between gap-3">
        <p className="text-lg font-semibold tracking-tight text-foreground" aria-live="polite">
          {day === today ? `Today, ${formatLongDay(day).replace(/^\w+, /, "")}` : formatLongDay(day)}
        </p>
        <div className="flex items-center gap-1.5">
          {day !== today && (
            <button type="button" onClick={() => onChange(today)} className="min-h-11 cursor-pointer rounded-full px-4 text-sm font-semibold text-primary hover:bg-surface">
              Today
            </button>
          )}
          <button type="button" aria-label="Previous week" onClick={() => onChange(addDaysIso(day, -7))} className={arrow}>
            <ChevronLeft size={18} aria-hidden="true" />
          </button>
          <button type="button" aria-label="Next week" onClick={() => onChange(addDaysIso(day, 7))} className={arrow}>
            <ChevronRight size={18} aria-hidden="true" />
          </button>
        </div>
      </div>
      <div className="mt-3 grid grid-cols-7 gap-1 sm:gap-1.5" role="group" aria-label="Choose a day">
        {days.map((item) => {
          const count = counts.get(item) ?? 0;
          const picked = item === day;
          return (
            <button
              key={item}
              type="button"
              aria-pressed={picked}
              aria-label={`${formatLongDay(item)}, ${count} ${count === 1 ? "visit" : "visits"}`}
              onClick={() => onChange(item)}
              className={cn(
                "relative isolate flex h-24 min-w-0 cursor-pointer flex-col items-center justify-between overflow-hidden rounded-xl py-2.5 transition-colors duration-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 sm:rounded-2xl",
                picked ? "bg-primary text-white" : "bg-surface text-foreground hover:bg-secondary",
              )}
            >
              <span
                aria-hidden="true"
                className={cn("absolute inset-x-0 bottom-0 -z-10 transition-[height] duration-700 ease-expo", picked ? "bg-[#0d4c7a]" : "bg-[#cfe1ef]")}
                style={{ height: `${(count / most) * 70}%` }}
              />
              <span className="text-xs font-semibold sm:text-sm">{item === today ? "Today" : formatWeekdayShort(item)}</span>
              <span className="text-xl font-semibold tabular-nums leading-none tracking-tight sm:text-2xl">{formatDayMonth(item).replace(/\D+/g, "")}</span>
              <span className="text-xs tabular-nums sm:text-sm">
                {count || "–"}
                {count > 0 && <span className="hidden sm:inline"> {count === 1 ? "visit" : "visits"}</span>}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Active and finished visits per clinic day; cancelled ones no longer take up the day. */
export function countByDay(days: string[]) {
  const counts = new Map<string, number>();
  for (const day of days) counts.set(day, (counts.get(day) ?? 0) + 1);
  return counts;
}
