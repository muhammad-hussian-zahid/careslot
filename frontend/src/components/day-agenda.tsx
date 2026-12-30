"use client";

import { Fragment, type ReactNode } from "react";
import { Check } from "lucide-react";
import { formatTime } from "@/lib/format";
import type { Appointment, AppointmentStatus } from "@/lib/types";
import { cn } from "@/lib/utils";
import { hasStarted, nextStatuses } from "@/lib/visits";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/badge";

export type ChangeStatus = (visit: Appointment, status: AppointmentStatus) => void;

/** The buttons a visit accepts right now, most likely one first. */
export function VisitActions({ visit, busy, onChange, onDark = false }: { visit: Appointment; busy: boolean; onChange: ChangeStatus; onDark?: boolean }) {
  const options = nextStatuses(visit);
  if (!options.length) return null;
  const quiet = onDark ? "px-3 text-white hover:bg-white/15 hover:text-white" : "px-3 text-foreground hover:bg-secondary";
  return (
    <div className="flex flex-wrap gap-2">
      {options.includes("confirmed") && (
        <Button size="sm" disabled={busy} className="h-11" onClick={() => onChange(visit, "confirmed")}>
          <Check size={16} aria-hidden="true" />
          Confirm
        </Button>
      )}
      {options.includes("completed") && (
        <Button size="sm" variant={onDark ? "light" : "default"} disabled={busy} className="h-11" onClick={() => onChange(visit, "completed")}>
          <Check size={16} aria-hidden="true" />
          Completed
        </Button>
      )}
      {options.includes("no_show") && (
        <Button size="sm" variant="ghost" disabled={busy} className={cn("h-11", quiet)} onClick={() => onChange(visit, "no_show")}>
          No-show
        </Button>
      )}
      {options.includes("cancelled") && (
        <Button size="sm" variant="ghost" disabled={busy} className={cn("h-11", quiet)} onClick={() => onChange(visit, "cancelled")}>
          Cancel
        </Button>
      )}
    </div>
  );
}

const gapLabel = (minutes: number) => {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return [hours && `${hours} h`, rest && `${rest} min`].filter(Boolean).join(" ");
};

/** One doctor's day in order: every visit is a slot, and the free time between them is shown to scale. */
export function DayAgenda({ visits, isToday, busyId, onChange, empty }: { visits: Appointment[]; isToday: boolean; busyId: number | null; onChange: ChangeStatus; empty: ReactNode }) {
  if (!visits.length) return <>{empty}</>;
  const now = Date.now();
  const nextIndex = visits.findIndex((visit) => Date.parse(visit.ends_at) > now);

  return (
    <ol className="space-y-1.5">
      {visits.map((visit, index) => {
        const previous = visits[index - 1];
        const gap = previous ? Math.round((Date.parse(visit.starts_at) - Date.parse(previous.ends_at)) / 60_000) : 0;
        const confirmed = visit.status === "confirmed";
        const pending = visit.status === "pending";
        return (
          <Fragment key={visit.id}>
            {gap >= 10 && (
              <li className="flex items-center pl-[5.5rem] text-sm text-muted-foreground sm:pl-28" style={{ height: Math.min(96, 24 + gap / 3) }}>
                {gapLabel(gap)} free
              </li>
            )}
            {isToday && index === nextIndex && <NowMarker />}
            <li className="grid grid-cols-[5rem_minmax(0,1fr)] gap-2 sm:grid-cols-[6.5rem_minmax(0,1fr)]">
              <p className="pt-4 text-base font-semibold tabular-nums tracking-tight text-foreground sm:text-lg">{formatTime(visit.starts_at)}</p>
              <article
                style={{ "--d": `${index * 60}ms` } as React.CSSProperties}
                className={cn(
                  "board-slot flex flex-col gap-4 rounded-2xl p-4 sm:p-5 xl:flex-row xl:items-center xl:justify-between",
                  pending && "bg-[#4bbedd] text-[#00111e]",
                  confirmed && "bg-primary text-white",
                  !pending && !confirmed && "bg-surface text-foreground",
                )}
              >
                <div className="min-w-0">
                  <h3 className="text-lg font-semibold tracking-tight">{visit.patient_name ?? "Patient"}</h3>
                  <p className="mt-0.5 text-base">{visit.reason || "No reason given"}</p>
                  <p className="mt-1 text-sm">
                    {pending ? "Waiting for you to confirm" : confirmed ? (hasStarted(visit, now) ? "Confirmed, not closed yet" : "Confirmed") : <StatusBadge status={visit.status} />}
                  </p>
                </div>
                <VisitActions visit={visit} busy={busyId === visit.id} onChange={onChange} onDark={confirmed} />
              </article>
            </li>
          </Fragment>
        );
      })}
      {isToday && nextIndex === -1 && <NowMarker />}
    </ol>
  );
}

function NowMarker() {
  return (
    <li className="flex items-center gap-3 py-2 text-sm font-semibold text-accent">
      <span aria-hidden="true" className="now-dot relative size-2.5 rounded-full bg-accent" />
      Now, {formatTime(new Date())}
    </li>
  );
}
