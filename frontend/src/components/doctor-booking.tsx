"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, CalendarDays, CheckCircle2, ChevronLeft, ChevronRight, Clock3, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { api, errorMessage, isUnauthenticated } from "@/lib/api";
import {
  addDaysIso,
  clinicTodayIso,
  formatDayMonth,
  formatLongDay,
  formatTime,
  formatWeekdayShort,
  initials,
  newIdempotencyKey,
} from "@/lib/format";
import type { DaySlots, Doctor, User } from "@/lib/types";
import { Button, ButtonArrow } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/workspace";

export function DoctorBooking({ id }: { id: string }) {
  const router = useRouter();
  const [todayIso] = useState(() => clinicTodayIso());
  const [doctor, setDoctor] = useState<Doctor | null>(null);
  const [doctorError, setDoctorError] = useState("");
  const [viewer, setViewer] = useState<User | null | undefined>(undefined);
  const [windowStart, setWindowStart] = useState(todayIso);
  const [rangeDays, setRangeDays] = useState<DaySlots[]>([]);
  const [selectedDay, setSelectedDay] = useState(todayIso);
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

  const loginHref = `/login?next=${encodeURIComponent(`/doctors/${id}`)}`;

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
      await api.book(doctor.id, selectedSlot, reason.trim(), intentRef.current.key);
      toast.success(`Requested ${formatTime(selectedSlot)} on ${formatLongDay(selectedDay)}. You'll see it confirmed in My appointments.`);
      router.push("/appointments");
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
      <div className="mx-auto max-w-6xl px-5 py-12 sm:px-8" aria-busy="true" aria-label="Loading doctor">
        <div className="grid gap-6 lg:grid-cols-[0.82fr_1.18fr]">
          <Skeleton className="h-80 rounded-3xl" />
          <Skeleton className="h-[28rem] rounded-3xl" />
        </div>
      </div>
    );
  }

  const slots = rangeDays.find((item) => item.day === selectedDay)?.slots ?? [];
  const days = loadingRange ? Array.from({ length: 7 }, (_, i) => ({ day: addDaysIso(windowStart, i), slots: [] })) : rangeDays;
  const canGoPrev = windowStart > todayIso;
  const signedOut = viewer === null;
  const wrongRole = viewer != null && viewer.role !== "patient";

  return (
    <div className="min-h-[80svh] bg-background pb-20 pt-6 sm:pt-10">
      <div className="mx-auto max-w-6xl px-5 sm:px-8">
        <Link
          href="/doctors"
          className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-muted-foreground transition-colors hover:text-primary"
        >
          <ArrowLeft size={16} aria-hidden="true" />
          All doctors
        </Link>

        <div className="mt-4 grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,0.82fr)_minmax(0,1.18fr)] lg:items-start">
          <aside className="rounded-3xl bg-[#e2ecf5] p-6 sm:p-8 lg:sticky lg:top-24">
            <div className="grid size-16 place-items-center rounded-2xl bg-primary text-xl font-bold text-primary-foreground" aria-hidden="true">
              {initials(doctor.full_name)}
            </div>
            <h1 className="mt-5 text-3xl font-bold tracking-tight text-foreground sm:text-4xl">{doctor.full_name}</h1>
            <p className="mt-1 text-base font-semibold text-primary">{doctor.specialty_name}</p>
            <p className="mt-4 text-base leading-relaxed text-foreground">
              {doctor.bio || "In-person consultations with time to talk through your symptoms and next steps."}
            </p>

            <ul className="mt-6 space-y-3 rounded-2xl bg-white/70 p-5 text-sm">
              <li className="flex items-center gap-3 text-foreground">
                <Clock3 size={17} className="shrink-0 text-primary" aria-hidden="true" />
                <span className="tabular-nums">{doctor.consultation_minutes}-minute visit</span>
              </li>
              <li className="flex items-center gap-3 text-foreground">
                <CalendarDays size={17} className="shrink-0 text-primary" aria-hidden="true" />
                <span>In person, clinic time (Asia/Karachi)</span>
              </li>
              <li className="flex items-start gap-3 text-foreground">
                <ShieldCheck size={17} className="mt-0.5 shrink-0 text-primary" aria-hidden="true" />
                <span>Reschedule or cancel online up to 2 hours before</span>
              </li>
            </ul>
          </aside>

          <section className="rounded-3xl bg-surface p-5 sm:p-8" aria-labelledby="schedule-heading">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <h2 id="schedule-heading" className="text-2xl font-bold tracking-tight text-foreground">
                  Choose a time
                </h2>
                <p className="mt-1 text-sm text-muted-foreground">Open times for the next 7 days.</p>
              </div>
              <label className="block w-full sm:w-48">
                <span className="mb-1 block text-sm font-semibold text-foreground">Go to date</span>
                <Input
                  type="date"
                  min={todayIso}
                  value={selectedDay}
                  className="bg-card"
                  onChange={(event) => {
                    const picked = event.target.value;
                    if (!picked || picked < todayIso) return;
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
                  onClick={() => {
                    const next = addDaysIso(windowStart, 7);
                    setWindowStart(next);
                    setSelectedDay(next);
                  }}
                  aria-label="Next 7 days"
                  className="grid size-11 cursor-pointer place-items-center rounded-full bg-card text-foreground transition-colors hover:bg-primary hover:text-primary-foreground"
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
                      {loadingRange ? "…" : openCount > 0 ? `${openCount} open` : "Full"}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="mt-7" aria-live="polite">
              <p className="text-sm font-semibold text-foreground">Open times</p>
              {loadingRange ? (
                <div className="mt-3 grid grid-cols-2 gap-2 min-[480px]:grid-cols-3 sm:grid-cols-4">
                  {Array.from({ length: 4 }, (_, i) => (
                    <Skeleton key={i} className="h-11 rounded-full bg-card" />
                  ))}
                </div>
              ) : slots.length ? (
                <div className="mt-3 grid grid-cols-2 gap-2 min-[480px]:grid-cols-3 sm:grid-cols-4" role="group" aria-label="Open times">
                  {slots.map((slot) => {
                    const active = selectedSlot === slot.starts_at;
                    return (
                      <button
                        key={slot.starts_at}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setSelectedSlot(slot.starts_at)}
                        className={`flex min-h-11 cursor-pointer items-center justify-center gap-1.5 rounded-full px-3 text-sm font-semibold tabular-nums transition-[background-color,color,transform] duration-300 ease-expo active:scale-95 ${
                          active ? "bg-primary text-primary-foreground" : "bg-card text-foreground hover:bg-secondary"
                        }`}
                      >
                        {active && <CheckCircle2 size={15} aria-hidden="true" />}
                        {formatTime(slot.starts_at)}
                      </button>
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

            <div className="mt-7 flex flex-col-reverse justify-between gap-3 sm:flex-row sm:items-center">
              <p className="text-sm text-muted-foreground">
                {selectedSlot
                  ? `${formatTime(selectedSlot)}, ${formatLongDay(selectedDay)}. Pending until the clinic confirms.`
                  : "Pick a time to continue."}
              </p>
              {signedOut ? (
                <Button size="lg" asChild>
                  <Link href={loginHref}>
                    Sign in to book
                    <ButtonArrow />
                  </Link>
                </Button>
              ) : (
                <Button size="lg" disabled={!selectedSlot || busy || wrongRole || viewer === undefined} onClick={() => void book()}>
                  {busy ? "Requesting…" : "Request appointment"}
                  {!busy && <ButtonArrow />}
                </Button>
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
