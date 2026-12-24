"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, CalendarDays, CheckCircle2, ChevronLeft, ChevronRight, Clock3, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import type { DaySlots, Doctor } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

function clinicDateIso(offsetDays = 0): string {
  const target = new Date(Date.now() + offsetDays * 86400000);
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Karachi" }).format(target);
}

function addDaysIso(isoDate: string, delta: number): string {
  const base = new Date(`${isoDate}T12:00:00+05:00`);
  const next = new Date(base.getTime() + delta * 86400000);
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Karachi" }).format(next);
}

function formatDayPill(isoDate: string) {
  const d = new Date(`${isoDate}T12:00:00+05:00`);
  return {
    weekday: new Intl.DateTimeFormat("en", { weekday: "short", timeZone: "Asia/Karachi" }).format(d),
    dayNum: new Intl.DateTimeFormat("en", { day: "numeric", month: "short", timeZone: "Asia/Karachi" }).format(d),
  };
}

export function DoctorBooking({ id }: { id: string }) {
  const router = useRouter();
  const todayIso = useMemo(() => clinicDateIso(0), []);
  const [doctor, setDoctor] = useState<Doctor | null>(null);
  const [windowStart, setWindowStart] = useState(todayIso);
  const [rangeDays, setRangeDays] = useState<DaySlots[]>([]);
  const [selectedDay, setSelectedDay] = useState(todayIso);
  const [selectedSlot, setSelectedSlot] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [loadingRange, setLoadingRange] = useState(true);
  const [busy, setBusy] = useState(false);

  const intentRef = useRef<{ signature: string; key: string } | null>(null);

  useEffect(() => {
    api
      .doctor(id)
      .then(setDoctor)
      .catch((reasonErr) =>
        setError(reasonErr instanceof Error ? reasonErr.message : "Doctor not found."),
      );
  }, [id]);

  useEffect(() => {
    let active = true;
    setLoadingRange(true);
    setError("");
    api
      .availabilityRange(id, 7, windowStart)
      .then((daysData) => {
        if (!active) return;
        setRangeDays(daysData);
        setSelectedSlot("");
        const currentMatch = daysData.find((d) => d.day === selectedDay);
        if (!currentMatch) {
          const firstWithSlots = daysData.find((d) => d.slots.length > 0) ?? daysData[0];
          if (firstWithSlots) setSelectedDay(firstWithSlots.day);
        } else if (currentMatch.slots.length === 0) {
          const firstOpen = daysData.find((d) => d.slots.length > 0);
          if (firstOpen) setSelectedDay(firstOpen.day);
        }
      })
      .catch((reasonErr) => {
        if (active) {
          setError(reasonErr instanceof Error ? reasonErr.message : "Unable to load available times.");
        }
      })
      .finally(() => {
        if (active) setLoadingRange(false);
      });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, windowStart]);

  const activeDayData = rangeDays.find((item) => item.day === selectedDay);
  const slots = activeDayData?.slots ?? [];
  const prettySelectedDate = useMemo(
    () =>
      new Intl.DateTimeFormat("en", {
        weekday: "long",
        month: "long",
        day: "numeric",
        timeZone: "Asia/Karachi",
      }).format(new Date(`${selectedDay}T12:00:00+05:00`)),
    [selectedDay],
  );

  async function book() {
    if (!doctor || !selectedSlot) return;
    const signature = `${doctor.id}:${selectedSlot}:${reason.trim()}`;
    if (!intentRef.current || intentRef.current.signature !== signature) {
      intentRef.current = {
        signature,
        key:
          typeof crypto !== "undefined" && "randomUUID" in crypto
            ? crypto.randomUUID()
            : `book-${Date.now()}-${Math.random().toString(36).slice(2)}`,
      };
    }

    setBusy(true);
    setError("");
    try {
      await api.book(doctor.id, selectedSlot, reason, intentRef.current.key);
      toast.success("Appointment requested. You can track confirmation in your schedule.");
      router.push("/appointments");
    } catch (reasonErr) {
      const message = reasonErr instanceof Error ? reasonErr.message : "Unable to book this time.";
      setError(message);
      if (message.toLowerCase().includes("authentication")) {
        router.push("/login");
      }
    } finally {
      setBusy(false);
    }
  }

  if (!doctor && !error) {
    return (
      <div className="mx-auto max-w-6xl px-5 py-12 sm:px-8">
        <div className="grid gap-6 lg:grid-cols-[0.85fr_1.15fr]">
          <div className="h-72 rounded-lg bg-surface" />
          <div className="h-96 rounded-lg bg-surface" />
        </div>
      </div>
    );
  }

  if (!doctor && error) {
    return (
      <div className="mx-auto max-w-4xl px-5 py-14 sm:px-8">
        <Link href="/doctors" className="inline-flex items-center gap-2 text-sm font-semibold text-primary hover:underline">
          <ArrowLeft size={16} aria-hidden="true" />
          Back to clinicians
        </Link>
        <div className="mt-6 rounded-2xl border border-red-200 bg-red-50 p-6 text-sm text-red-800" role="alert">
          {error}
        </div>
      </div>
    );
  }

  if (!doctor) return null;

  const canGoPrev = windowStart > todayIso;

  return (
    <div className="min-h-[80svh] bg-background py-8 sm:py-12">
      <div className="mx-auto max-w-6xl px-5 sm:px-8">
        <Link
          href="/doctors"
          className="inline-flex items-center gap-2 text-sm font-semibold text-muted-foreground transition-colors hover:text-primary"
        >
          <ArrowLeft size={16} aria-hidden="true" />
          All clinicians
        </Link>

        <div className="mt-6 grid gap-6 lg:grid-cols-[0.82fr_1.18fr] lg:items-start">
          <aside className="rounded-2xl border border-border bg-surface p-6">
            <span className="inline-block rounded-full bg-primary/15 px-3 py-1 text-xs font-semibold text-primary">
              {doctor.specialty_name}
            </span>
            <h1 className="mt-3 text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
              {doctor.full_name}
            </h1>
            <p className="mt-3 text-[15px] leading-relaxed text-muted-foreground">
              {doctor.bio || "Experienced clinician focused on unhurried, thorough in-person consultations."}
            </p>

            <dl className="mt-6 space-y-3 border-t border-border pt-5 text-sm">
              <div className="flex items-center gap-3 text-foreground">
                <Clock3 size={16} className="shrink-0 text-primary" aria-hidden="true" />
                <span className="tabular-nums">{doctor.consultation_minutes} minute consultation</span>
              </div>
              <div className="flex items-center gap-3 text-foreground">
                <CalendarDays size={16} className="shrink-0 text-primary" aria-hidden="true" />
                <span>In-person clinic · Asia/Karachi</span>
              </div>
              <div className="flex items-start gap-3 text-muted-foreground">
                <ShieldCheck size={16} className="mt-0.5 shrink-0 text-primary" aria-hidden="true" />
                <span>Cancel or reschedule online anytime more than 2 hours before the visit.</span>
              </div>
            </dl>
          </aside>

          <section className="rounded-2xl border border-border bg-surface p-5 sm:p-7" aria-label="Appointment scheduling">
            <div className="flex flex-col gap-4 border-b border-border pb-5 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <h2 className="text-xl font-bold text-foreground">Choose a day and time</h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  Live clinic availability shown across the next 7 days.
                </p>
              </div>
              <label className="block w-full sm:w-44">
                <span className="mb-1 block text-xs font-semibold text-muted-foreground">Jump to date</span>
                <Input
                  type="date"
                  min={todayIso}
                  value={selectedDay}
                  onChange={(event) => {
                    const picked = event.target.value;
                    if (!picked || picked < todayIso) return;
                    setSelectedDay(picked);
                    setWindowStart(picked);
                  }}
                />
              </label>
            </div>

            <div className="mt-5 flex items-center justify-between gap-2">
              <p className="text-sm font-semibold text-foreground">{prettySelectedDate}</p>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={!canGoPrev}
                  onClick={() => {
                    const prev = addDaysIso(windowStart, -7);
                    const clamped = prev < todayIso ? todayIso : prev;
                    setWindowStart(clamped);
                    setSelectedDay(clamped);
                  }}
                  aria-label="Previous 7 days"
                  className="grid size-9 cursor-pointer place-items-center rounded-full border border-border bg-card text-foreground transition-colors hover:border-primary disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <ChevronLeft size={16} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const next = addDaysIso(windowStart, 7);
                    setWindowStart(next);
                    setSelectedDay(next);
                  }}
                  aria-label="Next 7 days"
                  className="grid size-9 cursor-pointer place-items-center rounded-full border border-border bg-card text-foreground transition-colors hover:border-primary"
                >
                  <ChevronRight size={16} aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className="mt-3 grid grid-cols-7 gap-1.5" role="tablist" aria-label="7-day availability">
              {(loadingRange
                ? Array.from({ length: 7 }, (_, i) => ({ day: addDaysIso(windowStart, i), slots: [] }))
                : rangeDays
              ).map((dayItem) => {
                const { weekday, dayNum } = formatDayPill(dayItem.day);
                const isSelected = dayItem.day === selectedDay;
                const openCount = dayItem.slots.length;
                return (
                  <button
                    key={dayItem.day}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    onClick={() => {
                      setSelectedDay(dayItem.day);
                      setSelectedSlot("");
                    }}
                    className={`flex min-h-[68px] cursor-pointer flex-col items-center justify-center rounded-xl border px-1 py-2 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                      isSelected
                        ? "border-primary bg-primary text-primary-foreground"
                        : openCount > 0
                          ? "border-border bg-card text-foreground hover:border-primary/50"
                          : "border-border/60 bg-background/60 text-muted-foreground hover:bg-card"
                    }`}
                  >
                    <span className="text-[11px] font-medium opacity-85">{weekday}</span>
                    <span className="mt-0.5 text-xs font-semibold tabular-nums">{dayNum}</span>
                    <span
                      className={`mt-1 text-[11px] tabular-nums ${
                        isSelected
                          ? "font-semibold text-primary-foreground"
                          : openCount > 0
                            ? "font-semibold text-primary"
                            : "opacity-65"
                      }`}
                    >
                      {loadingRange ? "…" : openCount > 0 ? `${openCount} open` : "None"}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="mt-6">
              <p className="text-xs font-semibold text-muted-foreground">Available times (Asia/Karachi)</p>
              {loadingRange ? (
                <div className="mt-2.5 grid grid-cols-3 gap-2 sm:grid-cols-4">
                  <span className="h-11 rounded-full bg-card" />
                  <span className="h-11 rounded-full bg-card" />
                  <span className="h-11 rounded-full bg-card" />
                  <span className="h-11 rounded-full bg-card" />
                </div>
              ) : slots.length ? (
                <div className="mt-2.5 grid grid-cols-2 gap-2 sm:grid-cols-4" role="group" aria-label="Open time slots">
                  {slots.map((slot) => {
                    const label = new Intl.DateTimeFormat("en", {
                      hour: "numeric",
                      minute: "2-digit",
                      timeZone: "Asia/Karachi",
                    }).format(new Date(slot.starts_at));
                    const active = selectedSlot === slot.starts_at;
                    return (
                      <button
                        key={slot.starts_at}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setSelectedSlot(slot.starts_at)}
                        className={`flex min-h-11 cursor-pointer items-center justify-center gap-1.5 rounded-full border px-3 text-sm font-semibold tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                          active
                            ? "border-primary bg-primary text-primary-foreground"
                            : "border-border bg-card text-foreground hover:border-primary/60"
                        }`}
                      >
                        {active && <CheckCircle2 size={14} aria-hidden="true" />}
                        {label}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="mt-2.5 rounded-xl border border-border bg-card px-4 py-7 text-center">
                  <p className="text-sm font-semibold text-foreground">No open times on {prettySelectedDate}</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Select another highlighted day above or advance to next week.
                  </p>
                </div>
              )}
            </div>

            <label className="mt-6 block">
              <span className="mb-1.5 flex items-center justify-between text-sm font-semibold text-foreground">
                <span>
                  Reason for visit <span className="font-normal text-muted-foreground">(optional)</span>
                </span>
                <span className="text-xs font-normal tabular-nums text-muted-foreground">
                  {reason.length}/500
                </span>
              </span>
              <textarea
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                maxLength={500}
                rows={3}
                className="w-full resize-y rounded-xl border border-border bg-card px-3.5 py-2.5 text-sm text-foreground placeholder:text-muted-foreground/70 focus-visible:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/25"
                placeholder="Symptoms, follow-up topic, or anything helpful for the doctor"
              />
            </label>

            {error && (
              <p role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm font-medium text-red-800">
                {error}
              </p>
            )}

            <div className="mt-6 flex flex-col-reverse justify-between gap-3 border-t border-border pt-5 sm:flex-row sm:items-center">
              <p className="text-xs text-muted-foreground">
                Starts as pending until confirmed by the clinic.
              </p>
              <Button disabled={!selectedSlot || busy} onClick={book}>
                {busy ? "Requesting…" : "Request appointment"}
              </Button>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}