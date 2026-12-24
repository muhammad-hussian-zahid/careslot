import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { formatLongDay, formatWeekdayShort } from "@/lib/format";
import type { DaySlots, Doctor } from "@/lib/types";
import { bookingHref, firstOpening, shortOpening } from "@/components/use-openings";
import { Skeleton } from "@/components/workspace";

/** A doctor's week at a glance: each column fills with its share of open times, and links to the first one. */
export function WeekStrip({ doctor, days, loading }: { doctor: Doctor; days?: DaySlots[]; loading: boolean }) {
  if (!days) return loading ? <Skeleton className="h-36 bg-white" /> : null;
  const most = Math.max(1, ...days.map((d) => d.slots.length));
  const next = firstOpening(days);

  return (
    <div>
      <div className="flex h-28 gap-1.5" role="group" aria-label={`${doctor.full_name}, open times by day`}>
        {days.map((day, index) => {
          const count = day.slots.length;
          const column = "relative flex min-w-0 flex-1 flex-col items-center justify-end overflow-hidden rounded-xl bg-white";
          if (!count)
            return (
              <span key={day.day} className={column}>
                <span className="relative pb-2 text-sm font-medium text-muted-foreground">{formatWeekdayShort(day.day)}</span>
              </span>
            );
          return (
            <Link
              key={day.day}
              href={bookingHref(doctor.id, day.slots[0].starts_at)}
              aria-label={`${count} open times on ${formatLongDay(day.day)}`}
              className={`${column} group/day focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2`}
            >
              <span
                aria-hidden="true"
                className="week-fill absolute inset-x-0 bottom-0 rounded-xl bg-[#b6d0e4] transition-colors duration-300 group-hover/day:bg-primary"
                style={{ height: `${36 + (count / most) * 64}%`, "--i": index } as React.CSSProperties}
              />
              <span className="relative text-lg font-semibold tabular-nums leading-none text-primary transition-colors duration-300 group-hover/day:text-white">{count}</span>
              <span className="relative pb-2 pt-1 text-sm font-medium text-primary transition-colors duration-300 group-hover/day:text-white">{formatWeekdayShort(day.day)}</span>
            </Link>
          );
        })}
      </div>
      <p className="mt-3 text-sm text-foreground">
        {next ? (
          <Link href={bookingHref(doctor.id, next.slot.starts_at)} className="inline-flex items-center gap-1 font-semibold underline-offset-4 hover:underline">
            Next open {shortOpening(next)}
            <ArrowUpRight size={16} aria-hidden="true" />
          </Link>
        ) : (
          "Nothing open in the next seven days"
        )}
      </p>
    </div>
  );
}
