"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, CalendarDays, CalendarPlus, CheckCircle2, ChevronLeft, ChevronRight, Clock3, ShieldCheck } from "lucide-react";
import { api, errorMessage, isUnauthenticated } from "@/lib/api";
import {
  BOOKING_HORIZON_DAYS,
  addDaysIso,
  clinicDayOf,
  clinicTodayIso,
  formatDayMonth,
  formatLongDay,
  formatTime,
  formatWeekdayShort,
  newIdempotencyKey,
} from "@/lib/format";
import type { Appointment, DaySlots, Doctor, User } from "@/lib/types";
import { addToCalendar } from "@/lib/calendar";
import { Button, ButtonArrow } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { bookingHref } from "@/components/use-openings";
import { Skeleton } from "@/components/workspace";

const DAYPARTS = [
  { name: "Morning", until: 12 },
  { name: "Afternoon", until: 17 },
  { name: "Evening", until: 24 },
];
const clinicHour = (iso: string) => (new Date(iso).getUTCHours() + 5) % 24;

/** `initialSlot` is an ISO start time from a "book this slot" link; it is preselected if still open. */
export function DoctorBooking({ id, initialSlot }: { id: string; initialSlot?: string }) {
  const router = useRouter();
  const [todayIso] = useState(() => clinicTodayIso());
  const [doctor, setDoctor] = useState<Doctor | null>(null);
  const [doctorError, setDoctorError] = useState("");
  const [viewer, setViewer] = useState<User | null | undefined>(undefined);
  const [linkedDay] = useState(() => {
    if (!initialSlot || Number.isNaN(Date.parse(initialSlot))) return todayIso;
    const day = clinicDayOf(initialSlot);
    return day > todayIso ? day : todayIso;
  });
  // Stay on the current week when the linked day is in it, so the strip starts from today.
  const [windowStart, setWindowStart] = useState(() => (linkedDay <= addDaysIso(todayIso, 6) ? todayIso : linkedDay));
  const linkedSlotRef = useRef(initialSlot);
  const [booked, setBooked] = useState<Appointment | null>(null);
  const successRef = useRef<HTMLHeadingElement>(null);
  const [rangeDays, setRangeDays] = useState<DaySlots[]>([]);
  const [selectedDay, setSelectedDay] = useState(linkedDay);
  const [selectedSlot, setSelectedSlot] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [loadingRange, setLoadingRange] = useState(true);
  const [busy, setBusy] = useState(false);
  const intentRef = useRef<{ signature: string; key: string } | null>(null);
  const selectedDayRef = useRef(selectedDay);
  selectedDayRef.current = selectedDay;

  useEffect(() => {
    let active = true;
    api
      .doctor(id)
      .then((data) => active && setDoctor(data))
      .catch((reason) => active && setDoctorError(errorMessage(reason, "We couldn't find this doctor.")));
    api
      .session()
      .then((user) => active && setViewer(user))
      .catch(() => active && setViewer(null));
    return () => {
      active = false;
    };
  }, [id]);

  useEffect(() => {
    let active = true;
    setLoadingRange(true);
    setError("");
    api
      .availabilityRange(id, 7, windowStart)
      .then((days) => {
        if (!active) return;
        setRangeDays(days);
        setSelectedSlot("");
        const wanted = linkedSlotRef.current ? Date.parse(linkedSlotRef.current) : NaN;
        linkedSlotRef.current = undefined;
        if (!Number.isNaN(wanted)) {
          const day = days.find((d) => d.slots.some((slot) => Date.parse(slot.starts_at) === wanted));
          const slot = day?.slots.find((item) => Date.parse(item.starts_at) === wanted);
          if (day && slot) {
            setSelectedDay(day.day);
            setSelectedSlot(slot.starts_at);
            return;
          }
          setError("That time has just been taken. Here are the times still open.");
        }
        const current = days.find((d) => d.day === selectedDayRef.current);
        if (!current || current.slots.length === 0) {
          const firstOpen = days.find((d) => d.slots.length > 0) ?? days[0];
          if (firstOpen) setSelectedDay(firstOpen.day);
        }
      })
      .catch((reason) => active && setError(errorMessage(reason, "Unable to load open times.")))
      .finally(() => active && setLoadingRange(false));
    return () => {
      active = false;
    };
  }, [id, windowStart]);

  const loginHref = `/login?next=${encodeURIComponent(bookingHref(Number(id), selectedSlot || undefined))}`;

  useEffect(() => {
    if (!booked) return;
    window.scrollTo({ top: 0, behavior: "instant" });
    successRef.current?.focus({ preventScroll: true });
  }, [booked]);

  async function book() {
    if (!doctor || !selectedSlot) return;
    if (viewer === null) {
      router.push(loginHref);
      return;
    }
    const signature = `${doctor.id}:${selectedSlot}:${reason.trim()}`;
    if (intentRef.current?.signature !== signature) intentRef.current = { signature, key: newIdempotencyKey("book") };

    setBusy(true);
    setError("");
    try {
      setBooked(await api.book(doctor.id, selectedSlot, reason.trim(), intentRef.current.key));
    } catch (reason) {
      if (isUnauthenticated(reason)) {
        router.push(loginHref);
        return;
      }
      setError(errorMessage(reason, "Unable to book this time."));
    } finally {
      setBusy(false);
    }
  }

  if (doctorError) {
    return (
      <div className="mx-auto flex min-h-[60svh] max-w-xl flex-col items-start justify-center px-5 py-16 sm:px-8">
        <h1 className="text-3xl font-bold tracking-tight text-foreground">This doctor isn&apos;t available</h1>
        <p className="mt-3 text-base text-muted-foreground">{doctorError} They may no longer take bookings online.</p>
        <Button asChild className="mt-7">
          <Link href="/doctors">
            <ArrowLeft size={16} aria-hidden="true" />
            See all doctors
          </Link>
        </Button>
      </div>
    );
  }

  if (!doctor) {
    return (
      <div className="mx-auto max-w-7xl px-5 py-12 sm:px-8" aria-busy="true" aria-label="Loading doctor">
        <div className="grid gap-6 lg:grid-cols-[0.82fr_1.18fr]">
          <Skeleton className="h-80 rounded-3xl" />
          <Skeleton className="h-[28rem] rounded-3xl" />
        </div>
      </div>
    );
  }

  if (booked) {
    const bookedDay = clinicDayOf(booked.starts_at);
    return (
      <div className="mx-auto flex min-h-[80svh] max-w-7xl items-center px-2 pb-16 sm:px-3">
        <section className="ticket-in grid w-full gap-10 rounded-3xl bg-primary px-6 py-12 text-white sm:px-12 sm:py-16 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] lg:items-center lg:px-16">
          <div>
            <svg width="72" height="72" viewBox="0 0 72 72" fill="none" aria-hidden="true">
              <rect width="72" height="72" rx="20" fill="#4bbedd" />
              <path className="check-draw" pathLength={1} d="M21 37.5 31.5 48 52 25.5" stroke="#00111e" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            <h1 ref={successRef} tabIndex={-1} className="mt-8 text-[clamp(2.75rem,7vw,6rem)] font-semibold leading-[0.96] tracking-[-0.055em] outline-none">
              Your slot is held
            </h1>
            <p className="mt-5 max-w-[44ch] text-lg leading-relaxed">
              {doctor.full_name} still has to confirm. You can follow the status, move the visit or cancel it in My appointments.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Button asChild size="lg" variant="light" >
                <Link href="/appointments">
                  My appointments
                  <ButtonArrow tone="dark" />
                </Link>
              </Button>
              <Button asChild size="lg" variant="ghost" className="text-white hover:bg-white/10 hover:text-white">
                <Link href="/doctors">Find another doctor</Link>
              </Button>
            </div>
            <h2 className="mt-12 text-xl font-semibold tracking-tight">Before you come</h2>
            <ul className="mt-3 max-w-[48ch] space-y-2 text-base leading-relaxed">
              <li>Bring recent test results, scans or prescriptions.</li>
              <li>Note the medicines you take now, and any allergies.</li>
              <li>If you get much worse before then, don&apos;t wait. Go to an emergency department.</li>
            </ul>
          </div>
          <dl className="rounded-3xl bg-white p-7 text-foreground sm:p-9">
            <dt className="text-sm text-muted-foreground">{formatLongDay(bookedDay)}</dt>
            <dd className="mt-1 text-6xl font-semibold tabular-nums tracking-[-0.055em]">{formatTime(booked.starts_at)}</dd>
            <dt className="mt-8 text-sm text-muted-foreground">Doctor</dt>
            <dd className="text-xl font-semibold tracking-tight">{doctor.full_name}</dd>
            <dd className="text-base text-muted-foreground">
              {doctor.specialty_name}, {doctor.consultation_minutes} minutes in person
            </dd>
            <dd className="mt-8">
              <Button size="lg" className="w-full" onClick={() => addToCalendar(booked, doctor.full_name)}>
                <CalendarPlus size={18} aria-hidden="true" />
                Add to calendar
              </Button>
            </dd>
          </dl>
        </section>
      </div>
    );
  }

  const slots = rangeDays.find((item) => item.day === selectedDay)?.slots ?? [];
  const days = loadingRange ? Array.from({ length: 7 }, (_, i) => ({ day: addDaysIso(windowStart, i), slots: [] })) : rangeDays;
  const lastDay = addDaysIso(todayIso, BOOKING_HORIZON_DAYS);
  const canGoPrev = windowStart > todayIso;
  const signedOut = viewer === null;
  const wrongRole = viewer != null && viewer.role !== "patient";

  return (
    <div className="min-h-[80svh] bg-background pb-20 pt-6 sm:pt-10">
      <div className="mx-auto max-w-7xl px-5 sm:px-8">
        <Link
          href="/doctors"
          className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-muted-foreground transition-colors hover:text-primary"
        >
          <ArrowLeft size={16} aria-hidden="true" />
          All doctors
        </Link>

        <div className="mt-4 grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,0.82fr)_minmax(0,1.18fr)] lg:items-start">
          <aside className="rounded-3xl bg-primary p-6 text-white sm:p-9 lg:sticky lg:top-24">
            <h1 className="text-[clamp(2.5rem,4.6vw,4.25rem)] font-semibold leading-[0.98] tracking-[-0.05em]">{doctor.full_name}</h1>
            <p className="mt-3 text-lg font-semibold text-[#4bbedd]">{doctor.specialty_name}</p>
            <p className="mt-5 text-base leading-relaxed">
              {doctor.bio || "In-person consultations with time to talk through your symptoms and next steps."}
            </p>

            <ul className="mt-8 space-y-3.5 text-base lg:mt-16">
              <li className="flex items-center gap-3">
                <Clock3 size={17} className="shrink-0 text-[#4bbedd]" aria-hidden="true" />
                <span className="tabular-nums">{doctor.consultation_minutes}-minute visit</span>
              </li>
              <li className="flex items-center gap-3">
                <CalendarDays size={17} className="shrink-0 text-[#4bbedd]" aria-hidden="true" />
                <span>In person, clinic time (Asia/Karachi)</span>
              </li>
              <li className="flex items-start gap-3">
                <ShieldCheck size={17} className="mt-0.5 shrink-0 text-[#4bbedd]" aria-hidden="true" />
                <span>Reschedule or cancel online up to 2 hours before</span>
              </li>
            </ul>
          </aside>

          <section className="rounded-3xl bg-surface p-5 sm:p-8" aria-labelledby="schedule-heading">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <h2 id="schedule-heading" className="text-[clamp(1.75rem,3vw,2.5rem)] font-semibold tracking-[-0.04em] text-foreground">
                  Choose a time
                </h2>
                <p className="mt-1 text-sm text-muted-foreground">{windowStart === todayIso ? "Open times for the next 7 days." : `Open times from ${formatDayMonth(windowStart)} to ${formatDayMonth(addDaysIso(windowStart, 6))}.`}</p>
              </div>
              <label className="block w-full sm:w-48">
                <span className="mb-1 block text-sm font-semibold text-foreground">Go to date</span>
                <Input
                  type="date"
                  min={todayIso}
                  max={lastDay}
                  value={selectedDay}
                  className="bg-card"
                  onChange={(event) => {
                    const picked = event.target.value;
                    if (!picked || picked < todayIso || picked > lastDay) return;
                    setSelectedDay(picked);
                    setWindowStart(picked);
                  }}
                />
              </label>
            </div>

            <div className="mt-6 flex items-center justify-between gap-2">
              <p className="text-base font-semibold text-foreground">{formatLongDay(selectedDay)}</p>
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
                  className="grid size-11 cursor-pointer place-items-center rounded-full bg-card text-foreground transition-colors hover:bg-primary hover:text-primary-foreground disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-card disabled:hover:text-foreground"
                >
                  <ChevronLeft size={18} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  disabled={addDaysIso(windowStart, 7) > lastDay}
                  onClick={() => {
                    const next = addDaysIso(windowStart, 7);
                    setWindowStart(next);
                    setSelectedDay(next);
                  }}
                  aria-label="Next 7 days"
                  className="grid size-11 cursor-pointer place-items-center rounded-full bg-card text-foreground transition-colors hover:bg-primary hover:text-primary-foreground disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <ChevronRight size={18} aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className="-mx-1 mt-3 flex gap-1.5 overflow-x-auto px-1 pb-1 [scrollbar-width:thin] sm:grid sm:grid-cols-7 sm:overflow-visible" role="group" aria-label="Choose a day">
              {days.map((dayItem) => {
                const isSelected = dayItem.day === selectedDay;
                const openCount = dayItem.slots.length;
                return (
                  <button
                    key={dayItem.day}
                    type="button"
                    aria-pressed={isSelected}
                    aria-label={`${formatLongDay(dayItem.day)}, ${loadingRange ? "loading" : openCount ? `${openCount} open times` : "no open times"}`}
                    onClick={() => {
                      setSelectedDay(dayItem.day);
                      setSelectedSlot("");
                    }}
                    className={`flex min-h-[76px] min-w-[4.25rem] flex-1 cursor-pointer flex-col items-center justify-center rounded-2xl px-1 py-2 text-center transition-[background-color,color,transform] duration-300 ease-expo active:scale-95 ${
                      isSelected
                        ? "bg-primary text-primary-foreground"
                        : openCount > 0
                          ? "bg-card text-foreground hover:bg-secondary"
                          : "bg-card/60 text-muted-foreground hover:bg-card"
                    }`}
                  >
                    <span className="text-xs font-medium">{formatWeekdayShort(dayItem.day)}</span>
                    <span className="mt-0.5 text-sm font-bold tabular-nums">{formatDayMonth(dayItem.day)}</span>
                    <span className={`mt-1 text-xs tabular-nums ${isSelected ? "" : openCount > 0 ? "font-semibold text-primary" : ""}`}>
                      {loadingRange ? "…" : openCount > 0 ? `${openCount} open` : "None"}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="mt-7" aria-live="polite">
              <p className="sr-only">Open times</p>
              {loadingRange ? (
                <div className="mt-3 grid grid-cols-2 gap-2 min-[480px]:grid-cols-3 sm:grid-cols-4">
                  {Array.from({ length: 4 }, (_, i) => (
                    <Skeleton key={i} className="h-11 rounded-full bg-card" />
                  ))}
                </div>
              ) : slots.length ? (
                <div key={selectedDay} className="space-y-5">
                  {DAYPARTS.map((part, partIndex) => {
                    const from = partIndex ? DAYPARTS[partIndex - 1].until : 0;
                    const times = slots.filter((slot) => clinicHour(slot.starts_at) >= from && clinicHour(slot.starts_at) < part.until);
                    if (!times.length) return null;
                    return (
                      <div key={part.name} role="group" aria-label={`${part.name} times`}>
                        <p className="text-sm font-semibold text-foreground">{part.name}</p>
                        <div className="mt-2 grid grid-cols-2 gap-2 min-[480px]:grid-cols-3 sm:grid-cols-4">
                          {times.map((slot, index) => {
                            const active = selectedSlot === slot.starts_at;
                            return (
                              <button
                                key={slot.starts_at}
                                type="button"
                                aria-pressed={active}
                                onClick={() => setSelectedSlot(active ? "" : slot.starts_at)}
                                style={{ "--d": `${partIndex * 60 + index * 22}ms` } as React.CSSProperties}
                                className={`board-slot flex min-h-12 cursor-pointer items-center justify-center gap-1.5 rounded-xl px-3 text-[15px] font-semibold tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 ${
                                  active ? "bg-primary text-white" : "bg-[#cfe1ef] text-primary hover:bg-[#b6d0e4]"
                                }`}
                              >
                                {active && <CheckCircle2 size={16} aria-hidden="true" />}
                                {formatTime(slot.starts_at)}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="mt-3 rounded-2xl bg-card px-4 py-8 text-center">
                  <p className="text-sm font-semibold text-foreground">No open times on {formatLongDay(selectedDay)}</p>
                  <p className="mt-1 text-sm text-muted-foreground">Pick a day showing open times, or look at next week.</p>
                </div>
              )}
            </div>

            <label className="mt-7 block">
              <span className="mb-1.5 flex items-center justify-between gap-3 text-sm font-semibold text-foreground">
                <span>
                  Reason for visit <span className="font-normal text-muted-foreground">(optional)</span>
                </span>
                <span className="text-xs font-normal tabular-nums text-muted-foreground" aria-hidden="true">
                  {reason.length}/500
                </span>
              </span>
              <textarea
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                maxLength={500}
                rows={3}
                className="w-full resize-y rounded-xl border border-border bg-card px-3.5 py-2.5 text-base text-foreground placeholder:text-muted-foreground/70 focus-visible:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/25 sm:text-sm"
                placeholder="Symptoms, a follow-up, or anything the doctor should know"
              />
            </label>

            {error && (
              <p role="alert" className="mt-4 rounded-xl bg-red-50 px-3.5 py-2.5 text-sm font-medium text-red-800">
                {error}
              </p>
            )}
            {wrongRole && (
              <p className="mt-4 rounded-xl bg-secondary px-3.5 py-2.5 text-sm text-foreground">
                You&apos;re signed in as a {viewer.role}. Only patient accounts can book visits.
              </p>
            )}

            {selectedSlot ? (
              <div key={selectedSlot} className="ticket-in mt-7 flex flex-col justify-between gap-5 rounded-2xl bg-[#4bbedd] p-5 text-[#00111e] sm:flex-row sm:items-center sm:p-6">
                <div>
                  <p className="text-4xl font-semibold tabular-nums leading-none tracking-[-0.05em]">{formatTime(selectedSlot)}</p>
                  <p className="mt-2 text-base font-medium">{formatLongDay(selectedDay)}</p>
                </div>
                {signedOut ? (
                  <Button size="lg" asChild>
                    <Link href={loginHref}>
                      Sign in to book
                      <ButtonArrow />
                    </Link>
                  </Button>
                ) : (
                  <Button size="lg" disabled={busy || wrongRole || viewer === undefined} onClick={() => void book()}>
                    {busy ? "Requesting…" : "Request appointment"}
                    {!busy && <ButtonArrow />}
                  </Button>
                )}
              </div>
            ) : (
              <p className="mt-7 rounded-2xl bg-card p-5 text-base text-foreground sm:p-6">Pick a time above to hold it.</p>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
