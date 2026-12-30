"use client";

import { useMemo } from "react";
import { clinicHourOf, formatTime, initials, statusLabel } from "@/lib/format";
import type { Appointment, Doctor } from "@/lib/types";
import { cn } from "@/lib/utils";

const hourLabel = (hour: number) => `${hour % 12 || 12} ${hour % 24 < 12 ? "AM" : "PM"}`;

/** Every doctor's day side by side on one clock. Choosing a visit opens it below the board. */
export function ClinicBoard({ doctors, visits, isToday, selectedId, onSelect }: { doctors: Doctor[]; visits: Appointment[]; isToday: boolean; selectedId: number | null; onSelect: (id: number) => void }) {
  const rows = useMemo(() => {
    const list = doctors.map((doctor) => ({ id: doctor.id, name: doctor.full_name, detail: doctor.specialty_name }));
    // A deactivated doctor can still have visits on a past day.
    for (const visit of visits)
      if (!list.some((row) => row.id === visit.doctor_id)) list.push({ id: visit.doctor_id, name: visit.doctor_name ?? `Doctor #${visit.doctor_id}`, detail: "No longer active" });
    return list;
  }, [doctors, visits]);

  const startOf = (visit: Appointment) => clinicHourOf(visit.starts_at);
  const lengthOf = (visit: Appointment) => (Date.parse(visit.ends_at) - Date.parse(visit.starts_at)) / 3_600_000;
  const from = Math.min(9, ...visits.map((visit) => Math.floor(startOf(visit))));
  const to = Math.max(17, ...visits.map((visit) => Math.ceil(startOf(visit) + lengthOf(visit))));
  const span = to - from;
  const now = clinicHourOf(new Date());
  const at = (hour: number) => `${((hour - from) / span) * 100}%`;

  return (
    <div className="-mx-5 overflow-x-auto px-5 pb-2 [scrollbar-width:thin] sm:mx-0 sm:px-0" tabIndex={0} role="region" aria-label="Clinic day board">
      <div style={{ minWidth: `${9 + span * 5}rem` }}>
        <div className="ml-36 h-7 sm:ml-48" aria-hidden="true">
          <div className="relative h-full text-sm tabular-nums text-muted-foreground">
            {Array.from({ length: span }, (_, i) => (
              <span key={i} className="absolute top-0" style={{ left: at(from + i) }}>
                {hourLabel(from + i)}
              </span>
            ))}
          </div>
        </div>
        <ul className="space-y-1.5">
          {rows.map((row, rowIndex) => {
            const own = visits.filter((visit) => visit.doctor_id === row.id);
            return (
              <li key={row.id} className="flex items-stretch">
                <div className="sticky left-0 z-10 flex w-36 shrink-0 flex-col justify-center bg-background pr-3 sm:w-48">
                  <p className="truncate text-base font-semibold text-foreground">{row.name}</p>
                  <p className="truncate text-sm text-muted-foreground">{row.detail}</p>
                </div>
                <div className="relative h-16 flex-1 overflow-hidden rounded-xl bg-surface">
                  {isToday && now > from && now < to && <span aria-hidden="true" className="absolute inset-y-0 w-0.5 bg-accent" style={{ left: at(now) }} />}
                  {!own.length && <span className="absolute inset-0 flex items-center px-4 text-sm text-muted-foreground">No visits</span>}
                  {own.map((visit, index) => {
                    const name = visit.patient_name ?? "Patient";
                    return (
                      <button
                        key={visit.id}
                        type="button"
                        aria-pressed={visit.id === selectedId}
                        aria-label={`${name} with ${row.name} at ${formatTime(visit.starts_at)}, ${statusLabel(visit.status).toLowerCase()}`}
                        title={`${name}, ${formatTime(visit.starts_at)}`}
                        onClick={() => onSelect(visit.id)}
                        style={{ left: at(startOf(visit)), width: `calc(${(lengthOf(visit) / span) * 100}% - 3px)`, "--d": `${rowIndex * 50 + index * 40}ms` } as React.CSSProperties}
                        className={cn(
                          "board-slot absolute inset-y-1 grid cursor-pointer place-items-center rounded-lg text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#00111e]",
                          visit.status === "pending" && "bg-[#4bbedd] text-[#00111e] hover:bg-[#7fd1e8]",
                          visit.status === "confirmed" && "bg-primary text-white hover:bg-[#0d4c7a]",
                          visit.status === "completed" && "bg-[#b6d0e4] text-primary hover:bg-[#cfe1ef]",
                          visit.status === "no_show" && "bg-[#dbe3ea] text-foreground line-through",
                          visit.id === selectedId && "ring-2 ring-inset ring-[#00111e]",
                        )}
                      >
                        {initials(name)}
                      </button>
                    );
                  })}
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}

export function BoardKey() {
  return (
    <ul className="flex flex-wrap gap-x-5 gap-y-2 text-sm text-foreground" aria-label="Colours on the board">
      {[
        ["bg-[#4bbedd]", "To confirm"],
        ["bg-primary", "Confirmed"],
        ["bg-[#b6d0e4]", "Completed"],
        ["bg-[#dbe3ea]", "No-show"],
      ].map(([color, text]) => (
        <li key={text} className="flex items-center gap-2">
          <span aria-hidden="true" className={cn("size-3.5 rounded", color)} />
          {text}
        </li>
      ))}
    </ul>
  );
}
