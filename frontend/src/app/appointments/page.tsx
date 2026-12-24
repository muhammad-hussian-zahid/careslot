"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { CalendarDays, Clock3, History, Plus, RefreshCw, X } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import type { Appointment, AppointmentEvent, DaySlots } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";

function formatAppointment(value: string) {
  const date = new Date(value);
  return {
    date: new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: "Asia/Karachi" }).format(date),
    weekday: new Intl.DateTimeFormat("en", { weekday: "short", timeZone: "Asia/Karachi" }).format(date),
    time: new Intl.DateTimeFormat("en", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Karachi" }).format(date),
  };
}

function clinicTodayIso(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Karachi" }).format(new Date());
}

export default function PatientAppointmentsPage() {
  const todayIso = useMemo(() => clinicTodayIso(), []);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [filter, setFilter] = useState<"all" | "active" | "past">("all");
  const [rescheduleId, setRescheduleId] = useState<number | null>(null);
  const [rescheduleDays, setRescheduleDays] = useState<Record<number, DaySlots[]>>({});
  const [selectedDates, setSelectedDates] = useState<Record<number, string>>({});
  const [historyOpenId, setHistoryOpenId] = useState<number | null>(null);
  const [eventsMap, setEventsMap] = useState<Record<number, AppointmentEvent[]>>({});
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<number | null>(null);

  const rescheduleIntentRef = useRef<{ signature: string; key: string } | null>(null);

  async function load() {
    try {
      setAppointments(await api.appointments("page=1&page_size=100"));
      setError("");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to load appointments.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function cancel(id: number) {
    setBusyId(id);
    try {
      await api.cancel(id);
      toast.success("Appointment cancelled.");
      await load();
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : "Unable to cancel appointment.");
    } finally {
      setBusyId(null);
    }
  }

  async function toggleReschedule(appointment: Appointment) {
    const opening = rescheduleId === appointment.id ? null : appointment.id;
    setRescheduleId(opening);
    if (!opening) return;
    try {
      const range = await api.availabilityRange(String(appointment.doctor_id), 7, todayIso);
      setRescheduleDays((prev) => ({ ...prev, [appointment.id]: range }));
      const firstOpen = range.find((d) => d.slots.length > 0) ?? range[0];
      if (firstOpen) {
        setSelectedDates((prev) => ({ ...prev, [appointment.id]: firstOpen.day }));
      }
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : "Unable to load open times.");
    }
  }

  async function jumpDate(appointment: Appointment, day: string) {
    if (!day || day < todayIso) return;
    setSelectedDates((prev) => ({ ...prev, [appointment.id]: day }));
    try {
      const range = await api.availabilityRange(String(appointment.doctor_id), 7, day);
      setRescheduleDays((prev) => ({ ...prev, [appointment.id]: range }));
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : "Unable to load open times.");
    }
  }

  async function reschedule(appointment: Appointment, startsAt: string) {
    const signature = `${appointment.id}:${appointment.doctor_id}:${startsAt}`;
    if (!rescheduleIntentRef.current || rescheduleIntentRef.current.signature !== signature) {
      rescheduleIntentRef.current = {
        signature,
        key:
          typeof crypto !== "undefined" && "randomUUID" in crypto
            ? crypto.randomUUID()
            : `resched-${Date.now()}-${Math.random().toString(36).slice(2)}`,
      };
    }

    setBusyId(appointment.id);
    try {
      await api.reschedule(
        appointment.id,
        appointment.doctor_id,
        startsAt,
        appointment.reason,
        rescheduleIntentRef.current.key,
      );
      toast.success("Appointment rescheduled.");
      setRescheduleId(null);
      await load();
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : "Unable to reschedule.");
    } finally {
      setBusyId(null);
    }
  }

  async function toggleHistory(appointmentId: number) {
    if (historyOpenId === appointmentId) {
      setHistoryOpenId(null);
      return;
    }
    setHistoryOpenId(appointmentId);
    if (!eventsMap[appointmentId]) {
      try {
        const events = await api.appointmentEvents(appointmentId);
        setEventsMap((prev) => ({ ...prev, [appointmentId]: events }));
      } catch (reason) {
        toast.error(reason instanceof Error ? reason.message : "Unable to load history.");
      }
    }
  }

  const activeCount = appointments.filter((a) => a.status === "pending" || a.status === "confirmed").length;
  const pendingCount = appointments.filter((a) => a.status === "pending").length;
  const completedCount = appointments.filter((a) => a.status === "completed").length;

  const visibleAppointments = appointments.filter((a) => {
    if (filter === "active") return a.status === "pending" || a.status === "confirmed";
    if (filter === "past") return !["pending", "confirmed"].includes(a.status);
    return true;
  });

  return (
    <div className="min-h-[80svh] bg-background py-8 sm:py-10">
      <div className="mx-auto max-w-6xl px-5 sm:px-8">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
              My appointments
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Manage upcoming visits, reschedule more than 2 hours ahead, or inspect status history.
            </p>
          </div>
          <Button asChild>
            <Link href="/doctors">
              <Plus size={16} aria-hidden="true" />
              Book a visit
            </Link>
          </Button>
        </div>

        <section
          aria-label="Appointment summary"
          className="mt-6 grid grid-cols-3 divide-x divide-border overflow-hidden rounded-2xl border border-border bg-surface"
        >
          <div className="p-4 sm:px-6 sm:py-5">
            <p className="text-xs font-medium text-muted-foreground">Active visits</p>
            <p className="mt-1 text-2xl font-bold tabular-nums text-foreground sm:text-3xl">
              {loading ? "0" : activeCount}
            </p>
          </div>
          <div className="p-4 sm:px-6 sm:py-5">
            <p className="text-xs font-medium text-muted-foreground">Awaiting confirmation</p>
            <p className="mt-1 text-2xl font-bold tabular-nums text-primary sm:text-3xl">
              {loading ? "0" : pendingCount}
            </p>
          </div>
          <div className="p-4 sm:px-6 sm:py-5">
            <p className="text-xs font-medium text-muted-foreground">Completed</p>
            <p className="mt-1 text-2xl font-bold tabular-nums text-foreground sm:text-3xl">
              {loading ? "0" : completedCount}
            </p>
          </div>
        </section>

        <div className="mt-6 flex items-center justify-between border-b border-border">
          <div className="flex gap-6" role="tablist" aria-label="Filter appointments">
            {(
              [
                ["all", "All visits"],
                ["active", "Active"],
                ["past", "Past & cancelled"],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={filter === key}
                onClick={() => setFilter(key)}
                className={`cursor-pointer border-b-2 pb-3 text-sm font-semibold transition-colors ${
                  filter === key
                    ? "border-primary text-primary"
                    : "border-transparent text-muted-foreground hover:text-foreground"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <span className="hidden pb-3 text-xs text-muted-foreground sm:block">Times in Asia/Karachi</span>
        </div>

        {error && (
          <p role="alert" className="mt-6 rounded-xl border border-red-200 bg-red-50 p-4 text-sm font-medium text-red-800">
            {error}
          </p>
        )}

        <div className="mt-6 space-y-3">
          {loading ? (
            <>
              <div className="h-28 rounded-2xl bg-surface" />
              <div className="h-28 rounded-2xl bg-surface" />
            </>
          ) : visibleAppointments.length ? (
            visibleAppointments.map((appointment) => {
              const dt = formatAppointment(appointment.starts_at);
              const active = appointment.status === "pending" || appointment.status === "confirmed";
              const dayList = rescheduleDays[appointment.id] ?? [];
              const selectedDay = selectedDates[appointment.id] ?? todayIso;
              const activeDaySlots = dayList.find((d) => d.day === selectedDay)?.slots ?? [];
              const events = eventsMap[appointment.id];

              return (
                <article
                  key={appointment.id}
                  className="rounded-2xl border border-border bg-surface p-5 transition-colors"
                >
                  <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <h2 className="text-lg font-semibold text-foreground">
                          {appointment.doctor_name ?? "Clinic appointment"}
                        </h2>
                        <StatusBadge status={appointment.status} />
                      </div>
                      <p className="mt-1.5 text-sm font-medium tabular-nums text-foreground">
                        {dt.weekday}, {dt.date} · {dt.time}
                      </p>
                      {appointment.reason && (
                        <p className="mt-1 max-w-2xl text-sm text-muted-foreground">{appointment.reason}</p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 md:justify-end">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => void toggleHistory(appointment.id)}
                      >
                        <History size={15} aria-hidden="true" />
                        History
                      </Button>
                      {active && (
                        <>
                          <Button
                            variant="secondary"
                            size="sm"
                            disabled={busyId === appointment.id}
                            onClick={() => void toggleReschedule(appointment)}
                          >
                            <RefreshCw size={14} aria-hidden="true" />
                            Reschedule
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            disabled={busyId === appointment.id}
                            onClick={() => void cancel(appointment.id)}
                          >
                            <X size={14} aria-hidden="true" />
                            Cancel
                          </Button>
                        </>
                      )}
                    </div>
                  </div>

                  {rescheduleId === appointment.id && (
                    <div className="mt-5 border-t border-border pt-5">
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                        <div>
                          <p className="text-sm font-semibold text-foreground">Pick a new date and time</p>
                          <p className="text-xs text-muted-foreground">
                            Available up to 2 hours before your current visit.
                          </p>
                        </div>
                        <label className="w-full sm:w-44">
                          <span className="mb-1 block text-xs font-semibold text-muted-foreground">Jump to date</span>
                          <Input
                            type="date"
                            min={todayIso}
                            value={selectedDay}
                            onChange={(event) => void jumpDate(appointment, event.target.value)}
                          />
                        </label>
                      </div>

                      {dayList.length > 0 && (
                        <div className="mt-3 grid grid-cols-7 gap-1.5">
                          {dayList.map((item) => {
                            const d = new Date(`${item.day}T12:00:00+05:00`);
                            const isPicked = item.day === selectedDay;
                            return (
                              <button
                                key={item.day}
                                type="button"
                                onClick={() =>
                                  setSelectedDates((prev) => ({ ...prev, [appointment.id]: item.day }))
                                }
                                className={`cursor-pointer rounded-xl border px-1 py-2 text-center text-xs transition-colors ${
                                  isPicked
                                    ? "border-primary bg-primary text-primary-foreground"
                                    : "border-border bg-card text-foreground hover:border-primary/40"
                                }`}
                              >
                                <span className="block font-medium">
                                  {new Intl.DateTimeFormat("en", { weekday: "short", timeZone: "Asia/Karachi" }).format(d)}
                                </span>
                                <span className="mt-0.5 block font-semibold tabular-nums">
                                  {new Intl.DateTimeFormat("en", { day: "numeric", month: "short", timeZone: "Asia/Karachi" }).format(d)}
                                </span>
                                <span className="mt-0.5 block text-[11px] tabular-nums opacity-80">
                                  {item.slots.length} open
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      )}

                      <div className="mt-4 flex flex-wrap gap-2">
                        {activeDaySlots.length ? (
                          activeDaySlots.map((slot) => (
                            <Button
                              key={slot.starts_at}
                              size="sm"
                              variant="secondary"
                              disabled={busyId === appointment.id}
                              onClick={() => void reschedule(appointment, slot.starts_at)}
                              className="tabular-nums"
                            >
                              <Clock3 size={14} aria-hidden="true" />
                              {new Intl.DateTimeFormat("en", {
                                hour: "numeric",
                                minute: "2-digit",
                                timeZone: "Asia/Karachi",
                              }).format(new Date(slot.starts_at))}
                            </Button>
                          ))
                        ) : (
                          <span className="py-1 text-sm text-muted-foreground">
                            No open slots on this day. Select another day above.
                          </span>
                        )}
                      </div>
                    </div>
                  )}

                  {historyOpenId === appointment.id && (
                    <div className="mt-4 border-t border-border pt-4">
                      <p className="text-xs font-semibold text-muted-foreground">Status timeline</p>
                      {events ? (
                        events.length ? (
                          <ol className="mt-2.5 space-y-1.5 text-sm">
                            {events.map((ev) => (
                              <li key={ev.id} className="flex flex-wrap items-baseline justify-between gap-2 text-xs">
                                <span className="font-medium text-foreground">
                                  {ev.from_status ? `${ev.from_status} → ${ev.to_status}` : `Requested (${ev.to_status})`}
                                  <span className="ml-2 text-muted-foreground">by {ev.actor_role}</span>
                                </span>
                                <span className="tabular-nums text-muted-foreground">
                                  {new Intl.DateTimeFormat("en", {
                                    dateStyle: "medium",
                                    timeStyle: "short",
                                    timeZone: "Asia/Karachi",
                                  }).format(new Date(ev.created_at))}
                                </span>
                              </li>
                            ))}
                          </ol>
                        ) : (
                          <p className="mt-2 text-xs text-muted-foreground">No recorded status events yet.</p>
                        )
                      ) : (
                        <p className="mt-2 text-xs text-muted-foreground">Loading history…</p>
                      )}
                    </div>
                  )}
                </article>
              );
            })
          ) : (
            !error && (
              <div className="rounded-2xl border border-border bg-surface py-16 text-center">
                <CalendarDays size={28} className="mx-auto text-primary" aria-hidden="true" />
                <h2 className="mt-4 text-lg font-semibold text-foreground">
                  {filter === "all" ? "No appointments yet" : "No appointments in this view"}
                </h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  Browse the clinician directory to reserve your first visit.
                </p>
                <Button asChild className="mt-5">
                  <Link href="/doctors">Browse doctors</Link>
                </Button>
              </div>
            )
          )}
        </div>
      </div>
    </div>
  );
}