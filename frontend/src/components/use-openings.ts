"use client";

import { useEffect, useMemo, useState } from "react";
import { api } from "@/lib/api";
import { formatTime, formatWeekdayShort } from "@/lib/format";
import type { DaySlots, Doctor, Slot } from "@/lib/types";

export type Openings = Record<number, DaySlots[]>;

/** Real open times for a list of doctors over the coming days, keyed by doctor id. */
export function useOpenings(doctors: Doctor[], days = 7) {
  const [openings, setOpenings] = useState<Openings>({});
  const [loading, setLoading] = useState(true);
  const key = doctors.map((d) => d.id).join(",");

  useEffect(() => {
    if (!key) return;
    let active = true;
    setLoading(true);
    const ids = key.split(",");
    Promise.allSettled(ids.map((id) => api.availabilityRange(id, days))).then((results) => {
      if (!active) return;
      const next: Openings = {};
      results.forEach((result, i) => {
        if (result.status === "fulfilled") next[Number(ids[i])] = result.value;
      });
      setOpenings(next);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [key, days]);

  return { openings, loading };
}

export type NextOpening = { doctor: Doctor; slot: Slot; day: string };

export function firstOpening(days: DaySlots[] | undefined) {
  const day = days?.find((d) => d.slots.length > 0);
  return day ? { day: day.day, slot: day.slots[0] } : null;
}

/** The earliest open time across every doctor. */
export function useNextOpening(doctors: Doctor[], openings: Openings): NextOpening | null {
  return useMemo(() => {
    let best: NextOpening | null = null;
    for (const doctor of doctors) {
      const first = firstOpening(openings[doctor.id]);
      if (first && (!best || first.slot.starts_at < best.slot.starts_at)) best = { doctor, ...first };
    }
    return best;
  }, [doctors, openings]);
}

export const bookingHref = (doctorId: number, startsAt?: string) =>
  `/doctors/${doctorId}${startsAt ? `?at=${encodeURIComponent(startsAt)}` : ""}`;

export const shortOpening = (opening: { day: string; slot: Slot }) =>
  `${formatWeekdayShort(opening.day)} ${formatTime(opening.slot.starts_at)}`;
