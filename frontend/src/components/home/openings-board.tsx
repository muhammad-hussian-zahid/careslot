"use client";

import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import { formatDayMonth, formatLongDay, formatTime, formatWeekdayShort } from "@/lib/format";
import type { Doctor, Slot } from "@/lib/types";
import { bookingHref, type Openings } from "@/components/use-openings";
import { Segmented } from "@/components/ui/segmented";
import { Skeleton } from "@/components/workspace";

const PKT_OFFSET = 5 * 60;
/** Minutes since midnight in the clinic (Asia/Karachi has no daylight saving). */
const clinicMinutes = (iso: string) => {
  const date = new Date(iso);
  return (date.getUTCHours() * 60 + date.getUTCMinutes() + PKT_OFFSET) % 1440;
};
const slotEnd = (slot: Slot) => clinicMinutes(slot.starts_at) + (Date.parse(slot.ends_at) - Date.parse(slot.starts_at)) / 60_000;
const hourLabel = (hour: number) => `${hour % 12 || 12} ${hour % 24 < 12 ? "AM" : "PM"}`;

/** Every doctor's open times for one day, drawn to scale on a shared timeline. */
export function OpeningsBoard({ doctors, openings, loading }: { doctors: Doctor[]; openings: Openings; loading: boolean }) {
  const boardRef = useRef<HTMLDivElement>(null);
  const [pickedDay, setPickedDay] = useState("");
  const [cursor, setCursor] = useState("");

  const days = useMemo(() => {
    const all = new Set<string>();
    for (const list of Object.values(openings)) for (const day of list) if (day.slots.length) all.add(day.day);
    return [...all].sort().slice(0, 5);
  }, [openings]);
  const day = days.includes(pickedDay) ? pickedDay : (days[0] ?? "");

  const { startHour, endHour } = useMemo(() => {
    let min = Infinity;
    let max = -Infinity;
    for (const list of Object.values(openings))
      for (const item of list)
        for (const slot of item.slots) {
          min = Math.min(min, clinicMinutes(slot.starts_at));
          max = Math.max(max, slotEnd(slot));
        }
    return Number.isFinite(min) ? { startHour: Math.floor(min / 60), endHour: Math.ceil(max / 60) } : { startHour: 9, endHour: 17 };
  }, [openings]);

  const hours = Array.from({ length: endHour - startHour }, (_, i) => startHour + i);
  const span = (endHour - startHour) * 60;

  if (loading) {
    return (
      <div className="mt-10 space-y-3" aria-busy="true" aria-label="Loading open times">
        {Array.from({ length: 5 }, (_, i) => (
          <Skeleton key={i} className="h-16" />
        ))}
      </div>
    );
  }
  if (!days.length) {
    return (
      <p className="mt-10 rounded-3xl bg-surface p-8 text-base text-foreground">
        No open times in the next seven days.{" "}
        <Link href="/doctors" className="font-semibold text-primary underline underline-offset-4">
          Look further ahead with a doctor
        </Link>
      </p>
    );
  }

  return (
    <div>
      <div className="mt-8 lg:mt-10">
        <Segmented
          label="Choose a day"
          options={days.map((d) => [d, `${formatWeekdayShort(d)} ${formatDayMonth(d)}`] as const)}
          value={day}
          onChange={setPickedDay}
        />
      </div>

      <div
        ref={boardRef}
        className="group/board relative mt-6 lg:mt-8"
        onPointerMove={(event) => {
          const board = boardRef.current;
          const track = board?.querySelector<HTMLElement>("[data-track]");
          if (!board || !track || event.pointerType !== "mouse") return;
          const area = track.getBoundingClientRect();
          const ratio = (event.clientX - area.left) / area.width;
          if (ratio < 0 || ratio > 1) return setCursor("");
          board.style.setProperty("--cx", `${event.clientX - board.getBoundingClientRect().left}px`);
          const minutes = startHour * 60 + Math.floor((ratio * span) / 5) * 5;
          setCursor(`${Math.floor(minutes / 60) % 12 || 12}:${String(minutes % 60).padStart(2, "0")} ${minutes % 1440 < 720 ? "AM" : "PM"}`);
        }}
        onPointerLeave={() => setCursor("")}
      >
        <div className="hidden pl-56 lg:block" aria-hidden="true">
          <div className="relative h-8 text-sm tabular-nums text-muted-foreground">
            {hours.map((hour, i) => (
              <span key={hour} className="absolute top-0" style={{ left: `${(i / hours.length) * 100}%` }}>
                {hourLabel(hour)}
              </span>
            ))}
          </div>
        </div>

        {/* Time cursor */}
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute -top-1 bottom-0 left-0 z-10 hidden w-0.5 bg-[#4bbedd] transition-opacity duration-200 lg:block ${cursor ? "opacity-100" : "opacity-0"}`}
          style={{ transform: "translateX(var(--cx, 0px))" }}
        >
          <span className="absolute left-0 top-0 -translate-x-1/2 whitespace-nowrap rounded-full bg-[#4bbedd] px-3 py-1 text-sm font-bold tabular-nums text-[#00111e]">
            {cursor}
          </span>
        </div>

        <ul className="space-y-5 lg:space-y-2" aria-label={`Open times on ${formatLongDay(day)}`}>
          {doctors.map((doctor, row) => {
            const slots = openings[doctor.id]?.find((d) => d.day === day)?.slots ?? [];
            return (
              <li key={doctor.id} className="lg:flex lg:items-center">
                <Link href={bookingHref(doctor.id)} className="group/name flex items-baseline gap-2 lg:block lg:w-56 lg:shrink-0 lg:pr-4">
                  <span className="block truncate text-base font-semibold text-foreground transition-colors group-hover/name:text-accent">{doctor.full_name}</span>
                  <span className="block truncate text-sm text-muted-foreground">{doctor.specialty_name}</span>
                </Link>
                <div
                  data-track
                  key={day}
                  className="relative -mx-5 mt-2 flex gap-2 overflow-x-auto px-5 pb-1 [scrollbar-width:none] sm:-mx-8 sm:px-8 lg:mx-0 lg:mt-0 lg:block lg:h-16 lg:flex-1 lg:overflow-visible lg:rounded-xl lg:bg-surface lg:p-0"
                >
                  {slots.map((slot, i) => {
                    const start = clinicMinutes(slot.starts_at) - startHour * 60;
                    const length = slotEnd(slot) - clinicMinutes(slot.starts_at);
                    return (
                      <Link
                        key={slot.starts_at}
                        href={bookingHref(doctor.id, slot.starts_at)}
                        aria-label={`Book ${doctor.full_name} at ${formatTime(slot.starts_at)}`}
                        className="board-slot flex h-12 shrink-0 items-center justify-center rounded-xl bg-[#cfe1ef] px-4 text-sm font-semibold tabular-nums text-primary hover:bg-primary hover:text-white focus-visible:z-20 focus-visible:bg-primary focus-visible:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 lg:absolute lg:inset-y-1 lg:left-[calc(var(--x)+1.5px)] lg:h-auto lg:w-[calc(var(--w)-3px)] lg:rounded-lg lg:px-0 lg:text-[13px]"
                        style={
                          {
                            "--x": `${(start / span) * 100}%`,
                            "--w": `${(length / span) * 100}%`,
                            "--d": `${row * 45 + i * 14}ms`,
                          } as React.CSSProperties
                        }
                      >
                        <span className="lg:hidden">{formatTime(slot.starts_at)}</span>
                        {length >= 30 && <span className="hidden xl:inline">{formatTime(slot.starts_at).replace(/ [AP]M/, "")}</span>}
                      </Link>
                    );
                  })}
                  {!slots.length && (
                    <p className="flex h-12 items-center text-sm text-muted-foreground lg:absolute lg:inset-0 lg:h-auto lg:px-5">Nothing open this day</p>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
