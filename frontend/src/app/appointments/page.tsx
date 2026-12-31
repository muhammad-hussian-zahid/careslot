"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowRight, CalendarDays, CalendarPlus, History, Plus, RefreshCw, X } from "lucide-react";
import { toast } from "sonner";
import { onAppEvent } from "@/lib/events";
import { api, errorMessage } from "@/lib/api";
import {
  addDaysIso,
  BOOKING_HORIZON_DAYS,
  clinicDayOf,
  clinicTodayIso,
  formatDate,
  formatDateTime,
  formatDayMonth,
  formatDayNumber,
  formatLongDay,
  formatTime,
  formatWeekdayOf,
  formatWeekdayShort,
  newIdempotencyKey,
  statusLabel,
} from "@/lib/format";
import type { Appointment, AppointmentEvent, DaySlots } from "@/lib/types";
import { addToCalendar } from "@/lib/calendar";
import { hasStarted, isActive, isUpcoming } from "@/lib/visits";
import { Button, ButtonArrow } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/badge";
import { Segmented } from "@/components/ui/segmented";
import { Input } from "@/components/ui/input";
import { useConfirm } from "@/components/confirm-dialog";
import { RoleGate, Skeleton } from "@/components/workspace";

type Filter = "active" | "past" | "all";
const longDate = (iso: string) => formatLongDay(clinicDayOf(iso));
/** "today", "tomorrow" or "in 5 days", counted in clinic days. */
function daysAway(iso: string) {
  const days = Math.round((Date.parse(clinicDayOf(iso)) - Date.parse(clinicTodayIso())) / 86_400_000);
  return days <= 0 ? "today" : days === 1 ? "tomorrow" : `in ${days} days`;
}
const TWO_HOURS = 2 * 60 * 60 * 1000;

export default function AppointmentsPage() {
  return <RoleGate role="patient">{() => <PatientAppointments />}</RoleGate>;
}

function PatientAppointments() {
  const confirm = useConfirm();
  const [todayIso] = useState(() => clinicTodayIso());
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [filter, setFilter] = useState<Filter>("active");
  const [rescheduleId, setRescheduleId] = useState<number | null>(null);
  const [rescheduleDays, setRescheduleDays] = useState<DaySlots[] | null>(null);
  const [rescheduleDay, setRescheduleDay] = useState(todayIso);
  const [historyOpenId, setHistoryOpenId] = useState<number | null>(null);
  const [eventsMap, setEventsMap] = useState<Record<number, AppointmentEvent[]>>({});
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [newSlot, setNewSlot] = useState("");
  const rangeRequest = useRef(0);
  const rescheduleIntent = useRef<{ signature: string; key: string } | null>(null);

  async function load() {
    try {
      setAppointments(await api.myVisits());
      // A change adds to the history, so read it again next time it is opened.
      setEventsMap({});
      setHistoryOpenId(null);
      setError("");
    } catch (reason) {
      setError(errorMessage(reason, "Unable to load your appointments."));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
    // The assistant can book, move or cancel a visit while this page is open.
    return onAppEvent("visits", () => void load());
  }, []);

  async function cancel(appointment: Appointment) {
    const ok = await confirm({
      title: "Cancel this appointment?",
      body: `${appointment.doctor_name ?? "Your visit"} on ${formatDateTime(appointment.starts_at)}. The time is released for other patients.`,
      confirmLabel: "Cancel appointment",
      cancelLabel: "Keep appointment",
      destructive: true,
    });
    if (!ok) return;
    setBusyId(appointment.id);
    try {
      await api.cancel(appointment.id);
      toast.success("Appointment cancelled.");
      if (rescheduleId === appointment.id) setRescheduleId(null);
      await load();
    } catch (reason) {
      toast.error(errorMessage(reason, "Unable to cancel the appointment."));
    } finally {
      setBusyId(null);
    }
  }

  async function loadRange(appointment: Appointment, startDay: string) {
    const current = ++rangeRequest.current;
    setRescheduleDays(null);
    setNewSlot("");
    try {
      const range = await api.availabilityRange(String(appointment.doctor_id), 7, startDay);
      if (current !== rangeRequest.current) return;
      setRescheduleDays(range);
      const pick = range.find((day) => day.day === startDay && day.slots.length) ?? range.find((day) => day.slots.length) ?? range[0];
      if (pick) setRescheduleDay(pick.day);
    } catch (reason) {
      if (current !== rangeRequest.current) return;
      toast.error(errorMessage(reason, "Unable to load open times."));
      setRescheduleDays([]);
    }
  }

  function toggleReschedule(appointment: Appointment) {
    if (rescheduleId === appointment.id) {
      setRescheduleId(null);
      return;
    }
    setRescheduleId(appointment.id);
    setRescheduleDay(todayIso);
    void loadRange(appointment, todayIso);
  }

  async function reschedule(appointment: Appointment, startsAt: string) {
    const signature = `${appointment.id}:${appointment.doctor_id}:${startsAt}`;
    if (rescheduleIntent.current?.signature !== signature) {
      rescheduleIntent.current = { signature, key: newIdempotencyKey("resched") };
    }
    setBusyId(appointment.id);
    try {
      await api.reschedule(appointment.id, appointment.doctor_id, startsAt, appointment.reason, rescheduleIntent.current.key);
      toast.success(`Moved to ${formatDateTime(startsAt)}.`);
      setRescheduleId(null);
      await load();
    } catch (reason) {
      toast.error(errorMessage(reason, "Unable to reschedule."));
      // The time was probably just taken, so show what is still open.
      void loadRange(appointment, rescheduleDay);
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
        toast.error(errorMessage(reason, "Unable to load the history."));
        setHistoryOpenId(null);
      }
    }
  }

  const nextVisit = appointments
    .filter((a) => isUpcoming(a) && !hasStarted(a))
    .sort((a, b) => a.starts_at.localeCompare(b.starts_at))[0];
  // The API helper returns coming visits soonest first, then earlier ones most recent first.
  const visible = appointments.filter((a) => (filter === "all" ? true : (filter === "active") === isUpcoming(a)));

  return (
    <div className="min-h-[80svh] bg-background pb-20 pt-6 sm:pt-10">
      <div className="mx-auto max-w-7xl px-5 sm:px-8">
        <div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-end">
          <div>
            <h1 className="text-[clamp(2.5rem,6vw,5rem)] font-semibold leading-[0.98] tracking-[-0.055em] text-foreground">My appointments</h1>
            <p className="mt-2 text-base text-muted-foreground">Reschedule or cancel up to 2 hours before a visit. Times are clinic time.</p>
          </div>
          <Button asChild size="lg" className="self-start sm:self-auto">
            <Link href="/doctors">
              Book a visit
              <ButtonArrow />
            </Link>
          </Button>
        </div>

        {loading ? (
          <Skeleton className="mt-10 h-64 rounded-3xl" />
        ) : (
          nextVisit && (
            <section aria-labelledby="next-visit" className="ticket-in mt-10 grid gap-8 rounded-3xl bg-primary p-6 text-white sm:p-10 md:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] md:items-end">
              <div>
                <h2 id="next-visit" className="text-lg font-semibold text-[#4bbedd]">Your next visit is {daysAway(nextVisit.starts_at)}</h2>
                <p className="mt-6 text-[clamp(3.25rem,8.5vw,6.5rem)] font-semibold tabular-nums leading-[0.9] tracking-[-0.06em]">{formatTime(nextVisit.starts_at)}</p>
                <p className="mt-4 text-xl font-medium tracking-tight sm:text-2xl">{longDate(nextVisit.starts_at)}</p>
              </div>
              <div className="rounded-2xl bg-white/10 p-5 sm:p-6">
                <p className="text-xl font-semibold tracking-tight">{nextVisit.doctor_name ?? "Clinic appointment"}</p>
                <p className="mt-1 text-base text-[#cfe1ef]">
                  {nextVisit.status === "pending" ? "Held for you, waiting for the clinic to confirm" : "Confirmed by the clinic"}
                </p>
                {nextVisit.reason && <p className="mt-4 text-base">{nextVisit.reason}</p>}
                <p className="mt-4 text-base text-[#cfe1ef]">Bring any recent reports and the medicines you take now.</p>
                <Button variant="light" className="mt-5" onClick={() => addToCalendar(nextVisit, nextVisit.doctor_name ?? "your doctor")}>
                  <CalendarPlus size={16} aria-hidden="true" />
                  Add to calendar
                </Button>
              </div>
            </section>
          )
        )}

        <Segmented
          label="Show appointments"
          options={[["active", "Upcoming"], ["past", "Past and cancelled"], ["all", "All"]] as const}
          value={filter}
          onChange={setFilter}
          className="mt-12"
        />

        {error && (
          <p role="alert" className="mt-6 rounded-2xl bg-red-50 p-4 text-sm font-medium text-red-800">
            {error}
          </p>
        )}

        <div className="mt-5 space-y-3">
          {loading ? (
            <>
              <Skeleton className="h-28" />
              <Skeleton className="h-28" />
            </>
          ) : visible.length ? (
            visible.map((appointment) => {
              const active = isUpcoming(appointment);
              const unclosed = isActive(appointment) && !active;
              const changeable = active && new Date(appointment.starts_at).getTime() - Date.now() > TWO_HOURS;
              const busy = busyId === appointment.id;
              const rescheduling = rescheduleId === appointment.id;
              const historyOpen = historyOpenId === appointment.id;
              const events = eventsMap[appointment.id];
              const daySlots = rescheduleDays?.find((d) => d.day === rescheduleDay)?.slots ?? [];

              return (
                <article key={appointment.id} className="rounded-3xl bg-surface p-5 sm:p-6">
                  <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
                    <div className="flex min-w-0 items-start gap-4">
                      <div className="grid w-16 shrink-0 place-items-center rounded-2xl bg-card py-2.5 text-center" aria-hidden="true">
                        <span className="text-xs font-semibold text-muted-foreground">{formatWeekdayOf(appointment.starts_at)}</span>
                        <span className="text-xl font-bold tabular-nums leading-tight text-primary">
                          {formatDayNumber(appointment.starts_at)}
                        </span>
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2.5">
                          <h2 className="text-lg font-semibold text-foreground">{appointment.doctor_name ?? "Clinic appointment"}</h2>
                          <StatusBadge status={appointment.status} />
                        </div>
                        <p className="mt-1 text-sm font-medium tabular-nums text-foreground">
                          {formatDate(appointment.starts_at)} at {formatTime(appointment.starts_at)}
                        </p>
                        {appointment.reason && <p className="mt-1 max-w-xl text-sm text-muted-foreground">{appointment.reason}</p>}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 md:justify-end">
                      <Button variant="ghost" size="sm" aria-expanded={historyOpen} onClick={() => void toggleHistory(appointment.id)}>
                        <History size={15} aria-hidden="true" />
                        History
                      </Button>
                      {active && (
                        <>
                          <Button
                            variant={rescheduling ? "default" : "secondary"}
                            size="sm"
                            disabled={busy || !changeable}
                            aria-expanded={rescheduling}
                            title={changeable ? undefined : "Changes close 2 hours before the visit"}
                            onClick={() => toggleReschedule(appointment)}
                          >
                            <RefreshCw size={14} aria-hidden="true" />
                            Reschedule
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            disabled={busy || !changeable}
                            title={changeable ? undefined : "Changes close 2 hours before the visit"}
                            onClick={() => void cancel(appointment)}
                          >
                            <X size={14} aria-hidden="true" />
                            Cancel
                          </Button>
                        </>
                      )}
                    </div>
                  </div>
                  {active && !changeable && (
                    <p className="mt-3 text-sm text-muted-foreground">
                      {hasStarted(appointment) ? "This visit is happening now." : "This visit starts within 2 hours, so it can no longer be changed online."}
                    </p>
                  )}
                  {unclosed && <p className="mt-3 text-sm text-muted-foreground">This time has passed. The clinic hasn&apos;t closed the visit yet.</p>}

                  <div className="collapse-grid" data-open={rescheduling}>
                    <div>
                      {rescheduling && (
                        <div className="mt-5 rounded-2xl bg-card p-4 sm:p-5">
                          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                            <p className="text-base font-semibold text-foreground">Pick a new time</p>
                            <label className="block w-full sm:w-48">
                              <span className="mb-1 block text-sm font-semibold text-foreground">Go to date</span>
                              <Input
                                type="date"
                                min={todayIso}
                                max={addDaysIso(todayIso, BOOKING_HORIZON_DAYS)}
                                value={rescheduleDay}
                                onChange={(event) => {
                                  const picked = event.target.value;
                                  if (picked && picked >= todayIso) void loadRange(appointment, picked);
                                }}
                              />
                            </label>
                          </div>

                          {rescheduleDays === null ? (
                            <Skeleton className="mt-4 h-20" />
                          ) : (
                            <>
                              <div className="-mx-1 mt-4 flex gap-1.5 overflow-x-auto px-1 pb-1 [scrollbar-width:thin]" role="group" aria-label="Choose a day">
                                {rescheduleDays.map((day) => {
                                  const picked = day.day === rescheduleDay;
                                  return (
                                    <button
                                      key={day.day}
                                      type="button"
                                      aria-pressed={picked}
                                      onClick={() => {
                                        setRescheduleDay(day.day);
                                        setNewSlot("");
                                      }}
                                      className={`min-w-[4.5rem] flex-1 cursor-pointer rounded-2xl px-2 py-2.5 text-center text-xs transition-colors duration-200 ${
                                        picked ? "bg-primary text-primary-foreground" : day.slots.length ? "bg-surface text-foreground hover:bg-secondary" : "bg-surface text-muted-foreground"
                                      }`}
                                    >
                                      <span className="block font-medium">{formatWeekdayShort(day.day)}</span>
                                      <span className="mt-0.5 block text-sm font-bold tabular-nums">{formatDayMonth(day.day)}</span>
                                      <span className="mt-0.5 block tabular-nums opacity-80">{day.slots.length ? `${day.slots.length} open` : "None"}</span>
                                    </button>
                                  );
                                })}
                              </div>

                              <div className="mt-4 grid grid-cols-2 gap-2 min-[480px]:grid-cols-3 sm:grid-cols-5">
                                {daySlots.length ? (
                                  daySlots.map((slot) => (
                                    <button
                                      key={slot.starts_at}
                                      type="button"
                                      aria-pressed={newSlot === slot.starts_at}
                                      disabled={busy}
                                      onClick={() => setNewSlot(newSlot === slot.starts_at ? "" : slot.starts_at)}
                                      className={`board-slot min-h-12 cursor-pointer rounded-xl text-[15px] font-semibold tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 disabled:opacity-50 ${
                                        newSlot === slot.starts_at ? "bg-primary text-white" : "bg-[#cfe1ef] text-primary hover:bg-[#b6d0e4]"
                                      }`}
                                    >
                                      {formatTime(slot.starts_at)}
                                    </button>
                                  ))
                                ) : (
                                  <p className="col-span-full py-2 text-sm text-muted-foreground">No open times this day. Choose another day.</p>
                                )}
                              </div>
                              {newSlot && (
                                <div className="ticket-in mt-5 grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1.3fr)] sm:items-center sm:gap-3" aria-live="polite">
                                  <div className="rounded-2xl bg-surface p-4 sm:p-5">
                                    <p className="text-sm text-muted-foreground">Now</p>
                                    <p className="mt-1 text-2xl font-semibold tabular-nums tracking-tight text-muted-foreground line-through">{formatTime(appointment.starts_at)}</p>
                                    <p className="mt-1 text-sm text-muted-foreground">{longDate(appointment.starts_at)}</p>
                                  </div>
                                  <span aria-hidden="true" className="mx-auto text-primary">
                                    <ArrowRight size={22} className="hidden sm:block" />
                                    <ArrowDown size={22} className="sm:hidden" />
                                  </span>
                                  <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-[#4bbedd] p-4 text-[#00111e] sm:p-5">
                                    <div>
                                      <p className="text-sm">New time</p>
                                      <p className="mt-1 text-2xl font-semibold tabular-nums tracking-tight">{formatTime(newSlot)}</p>
                                      <p className="mt-1 text-sm">{longDate(newSlot)}</p>
                                    </div>
                                    <Button disabled={busy} onClick={() => void reschedule(appointment, newSlot)}>
                                      {busy ? "Moving…" : "Move visit"}
                                    </Button>
                                  </div>
                                </div>
                              )}
                            </>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="collapse-grid" data-open={historyOpen}>
                    <div>
                      {historyOpen && (
                        <div className="mt-5 rounded-2xl bg-card p-4 sm:p-5">
                          <p className="text-sm font-semibold text-foreground">Status history</p>
                          {events ? (
                            events.length ? (
                              <ol className="mt-3 space-y-2.5">
                                {events.map((event) => (
                                  <li key={event.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 text-sm">
                                    <span className="text-foreground">
                                      {event.event_type === "rescheduled"
                                        ? "Moved to a new time"
                                        : event.from_status
                                        ? `${statusLabel(event.from_status)} to ${statusLabel(event.to_status).toLowerCase()}`
                                        : `Requested as ${statusLabel(event.to_status).toLowerCase()}`}
                                      <span className="text-muted-foreground"> by {event.actor_role}</span>
                                    </span>
                                    <span className="tabular-nums text-muted-foreground">{formatDateTime(event.created_at)}</span>
                                  </li>
                                ))}
                              </ol>
                            ) : (
                              <p className="mt-2 text-sm text-muted-foreground">No status changes recorded yet.</p>
                            )
                          ) : (
                            <Skeleton className="mt-3 h-10 bg-surface" />
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                </article>
              );
            })
          ) : (
            !error && (
              <div className="rounded-3xl bg-surface px-6 py-16 text-center">
                <CalendarDays size={28} className="mx-auto text-primary" aria-hidden="true" />
                <h2 className="mt-4 text-lg font-semibold text-foreground">
                  {filter === "active" ? "No upcoming appointments" : filter === "past" ? "No past appointments" : "No appointments yet"}
                </h2>
                <p className="mx-auto mt-1 max-w-sm text-sm text-muted-foreground">Find a doctor and pick an open time to book your visit.</p>
                <Button asChild className="mt-6">
                  <Link href="/doctors">
                    <Plus size={16} aria-hidden="true" />
                    Find a doctor
                  </Link>
                </Button>
              </div>
            )
          )}
        </div>
      </div>
    </div>
  );
}
