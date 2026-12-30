"use client";

import { useEffect, useMemo, useState } from "react";
import { Plus, Save, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { api, errorMessage } from "@/lib/api";
import { clinicDayOf, clinicTodayIso, formatDateTime, formatMediumDay, formatTime } from "@/lib/format";
import type { Appointment, AppointmentStatus, TimeOff, User } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/select";
import { hasStarted, isUpcoming } from "@/lib/visits";
import { useConfirm } from "@/components/confirm-dialog";
import { DayAgenda, VisitActions } from "@/components/day-agenda";
import { countByDay, DayStrip } from "@/components/day-strip";
import {
  defaultWeeklyHours,
  hoursFromRules,
  rulesFromHours,
  validateWeeklyHours,
  WeeklyHoursEditor,
  type WeeklyHour,
} from "@/components/weekly-hours-editor";
import { EmptyState, RoleGate, SectionHeading, Skeleton, StatStrip, WorkspaceShell } from "@/components/workspace";

export default function DoctorPage() {
  return <RoleGate role="doctor">{(user) => <DoctorWorkspace user={user} />}</RoleGate>;
}

function DoctorWorkspace({ user }: { user: User }) {
  const confirm = useConfirm();
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [timeOff, setTimeOff] = useState<TimeOff[]>([]);
  const [hours, setHours] = useState<WeeklyHour[]>(() => defaultWeeklyHours(true));
  const [day, setDay] = useState(() => clinicTodayIso());
  const [loading, setLoading] = useState(true);
  const [savingSchedule, setSavingSchedule] = useState(false);
  const [updatingId, setUpdatingId] = useState<number | null>(null);
  const [timeOffStart, setTimeOffStart] = useState("");
  const [timeOffEnd, setTimeOffEnd] = useState("");
  const [timeOffReason, setTimeOffReason] = useState("");
  const [addingTimeOff, setAddingTimeOff] = useState(false);

  async function loadAppointments() {
    setAppointments(await api.myVisits());
  }

  useEffect(() => {
    let active = true;
    Promise.all([api.myVisits(), api.availability(), api.timeOff()])
      .then(([appointmentData, rules, timeOffData]) => {
        if (!active) return;
        setAppointments(appointmentData);
        setHours(hoursFromRules(rules));
        setTimeOff(timeOffData);
      })
      .catch((reason) => toast.error(errorMessage(reason, "Unable to load your workspace.")))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, []);

  async function saveHours() {
    const problem = validateWeeklyHours(hours);
    if (problem) {
      toast.error(problem);
      return;
    }
    setSavingSchedule(true);
    try {
      await api.saveAvailability(rulesFromHours(hours));
      toast.success("Weekly hours saved.");
    } catch (reason) {
      toast.error(errorMessage(reason, "Unable to save your hours."));
    } finally {
      setSavingSchedule(false);
    }
  }

  async function addTimeOff(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (timeOffEnd <= timeOffStart) {
      toast.error("Time off must end after it starts.");
      return;
    }
    setAddingTimeOff(true);
    try {
      const added = await api.addTimeOff(`${timeOffStart}:00+05:00`, `${timeOffEnd}:00+05:00`, timeOffReason.trim());
      if (added.overlapping_visits > 0) {
        const n = added.overlapping_visits;
        toast.warning(`Time off added, but ${n} booked ${n === 1 ? "visit is" : "visits are"} still in it. Cancel ${n === 1 ? "it" : "them"} if you can't attend.`);
      } else toast.success("Time off added. Those hours are hidden from patients.");
      setTimeOffStart("");
      setTimeOffEnd("");
      setTimeOffReason("");
      setTimeOff(await api.timeOff());
    } catch (reason) {
      toast.error(errorMessage(reason, "Unable to add time off."));
    } finally {
      setAddingTimeOff(false);
    }
  }

  async function removeTimeOff(item: TimeOff) {
    const ok = await confirm({
      title: "Remove this time off?",
      body: `${formatDateTime(item.starts_at)} to ${formatDateTime(item.ends_at)} becomes bookable again.`,
      confirmLabel: "Remove time off",
      destructive: true,
    });
    if (!ok) return;
    try {
      await api.deleteTimeOff(item.id);
      setTimeOff(await api.timeOff());
      toast.success("Time off removed.");
    } catch (reason) {
      toast.error(errorMessage(reason, "Unable to remove time off."));
    }
  }

  async function updateStatus(appointment: Appointment, status: AppointmentStatus) {
    const label = { confirmed: "confirmed", completed: "marked completed", no_show: "marked no-show", cancelled: "cancelled", pending: "updated" }[status];
    if (status === "cancelled" || status === "no_show") {
      const ok = await confirm({
        title: status === "cancelled" ? `Cancel ${appointment.patient_name ?? "this patient"}'s visit?` : "Mark as no-show?",
        body: "This is final and can't be undone.",
        confirmLabel: status === "cancelled" ? "Cancel visit" : "Mark no-show",
        destructive: true,
      });
      if (!ok) return;
    }
    setUpdatingId(appointment.id);
    try {
      await api.updateAppointment(appointment.id, status);
      toast.success(`Visit ${label}.`);
      await loadAppointments();
    } catch (reason) {
      toast.error(errorMessage(reason, "Unable to update the visit."));
    } finally {
      setUpdatingId(null);
    }
  }

  const byStart = (a: Appointment, b: Appointment) => a.starts_at.localeCompare(b.starts_at);
  const standing = useMemo(() => appointments.filter((a) => a.status !== "cancelled"), [appointments]);
  const counts = useMemo(() => countByDay(standing.map((a) => clinicDayOf(a.starts_at))), [standing]);
  const today = clinicTodayIso();
  const dayVisits = standing.filter((a) => clinicDayOf(a.starts_at) === day).sort(byStart);
  const waiting = appointments.filter((a) => a.status === "pending" && isUpcoming(a)).sort(byStart);
  const unclosed = appointments.filter((a) => (a.status === "confirmed" || a.status === "pending") && hasStarted(a) && !isUpcoming(a)).sort(byStart);
  const pendingCount = waiting.length;
  const firstName = user.full_name.replace(/^Dr\.?\s+/i, "").split(/\s+/)[0];

  return (
    <WorkspaceShell
      area="Doctor workspace"
      title={`Good to see you, Dr. ${firstName}`}
      description={
        loading
          ? "Loading your queue…"
          : pendingCount > 0
            ? `${pendingCount} new ${pendingCount === 1 ? "request is" : "requests are"} waiting for you to confirm.`
            : "Your queue is clear. Patients book against the weekly hours below."
      }
      nav={[
        { id: "appointments", label: "Visits", badge: pendingCount },
        { id: "schedule", label: "Weekly hours" },
        { id: "time-off", label: "Time off" },
      ]}
    >
      <StatStrip
        loading={loading}
        items={[
          { label: "Today", value: counts.get(today) ?? 0, tone: "primary" },
          { label: "Waiting to confirm", value: pendingCount },
          { label: "To close", value: unclosed.length },
        ]}
      />

      <section id="appointments" aria-labelledby="visits-title">
        <SectionHeading id="visits-title" title="Your day" description="Visits in order, with the free time between them. Clinic time, Asia/Karachi." />

        {loading ? (
          <Skeleton className="h-[28rem]" />
        ) : (
          <div className="grid gap-10 xl:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)] xl:gap-8">
            {(waiting.length > 0 || unclosed.length > 0) && (
              <div className="space-y-6 xl:order-2">
                <Queue title="Waiting for you" visits={waiting} busyId={updatingId} onChange={(visit, status) => void updateStatus(visit, status)} onOpenDay={setDay} />
                <Queue title="Finished, not closed" visits={unclosed} busyId={updatingId} onChange={(visit, status) => void updateStatus(visit, status)} onOpenDay={setDay} />
              </div>
            )}
            <div className={waiting.length || unclosed.length ? "min-w-0" : "min-w-0 xl:col-span-2"}>
              <DayStrip day={day} onChange={setDay} counts={counts} />
              <div className="mt-6" key={day}>
                <DayAgenda
                  visits={dayVisits}
                  isToday={day === today}
                  busyId={updatingId}
                  onChange={(visit, status) => void updateStatus(visit, status)}
                  empty={<EmptyState title={`Nothing booked on ${formatMediumDay(day)}`} body="Patients book against your weekly hours. Pick a day with visits above, or check your hours below." />}
                />
              </div>
            </div>
          </div>
        )}
      </section>

      <section id="schedule" aria-labelledby="schedule-title">
        <SectionHeading
          id="schedule-title"
          title="Weekly hours"
          description="Recurring clinic hours patients can book, in Asia/Karachi time."
          action={
            <Button disabled={savingSchedule || loading} onClick={() => void saveHours()}>
              <Save size={15} aria-hidden="true" />
              {savingSchedule ? "Saving…" : "Save hours"}
            </Button>
          }
        />
        {loading ? <Skeleton className="h-96" /> : <WeeklyHoursEditor idPrefix="my-hours" value={hours} onChange={setHours} disabled={savingSchedule} />}
      </section>

      <section id="time-off" aria-labelledby="time-off-title">
        <SectionHeading id="time-off-title" title="Time off" description="Block dates and times from patient booking, such as leave or a conference." />

        <div className="rounded-3xl bg-surface p-5 sm:p-7">
          <form className="grid gap-4 sm:grid-cols-2" onSubmit={addTimeOff}>
            <Field label="Starts (clinic time)">
              <Input required type="datetime-local" value={timeOffStart} onChange={(event) => setTimeOffStart(event.target.value)} className="bg-card" />
            </Field>
            <Field label="Ends (clinic time)">
              <Input
                required
                type="datetime-local"
                min={timeOffStart || undefined}
                value={timeOffEnd}
                onChange={(event) => setTimeOffEnd(event.target.value)}
                className="bg-card"
              />
            </Field>
            <Field label="Note (optional)" className="sm:col-span-2">
              <Input
                value={timeOffReason}
                onChange={(event) => setTimeOffReason(event.target.value)}
                maxLength={250}
                placeholder="Annual leave, conference, clinic closure"
                className="bg-card"
              />
            </Field>
            <div className="sm:col-span-2">
              <Button type="submit" variant="secondary" disabled={addingTimeOff} className="bg-card">
                <Plus size={16} aria-hidden="true" />
                {addingTimeOff ? "Adding…" : "Add time off"}
              </Button>
            </div>
          </form>

          {timeOff.length > 0 && (
            <ul className="mt-6 divide-y divide-border/70 rounded-2xl bg-card px-4 sm:px-5">
              {timeOff.map((item) => (
                <li key={item.id} className="flex items-center justify-between gap-3 py-3.5">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold tabular-nums text-foreground">
                      {formatDateTime(item.starts_at)} to {formatDateTime(item.ends_at)}
                    </p>
                    {item.reason && <p className="text-sm text-muted-foreground">{item.reason}</p>}
                  </div>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-9 shrink-0"
                    aria-label={`Remove time off starting ${formatDateTime(item.starts_at)}`}
                    title="Remove time off"
                    onClick={() => void removeTimeOff(item)}
                  >
                    <Trash2 size={16} aria-hidden="true" />
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </WorkspaceShell>
  );
}

const QUEUE_LENGTH = 4;

function Queue({ title, visits, busyId, onChange, onOpenDay }: { title: string; visits: Appointment[]; busyId: number | null; onChange: (visit: Appointment, status: AppointmentStatus) => void; onOpenDay: (day: string) => void }) {
  const [all, setAll] = useState(false);
  if (!visits.length) return null;
  const shown = all ? visits : visits.slice(0, QUEUE_LENGTH);
  return (
    <div className="rounded-3xl bg-[#dce9f4] p-4 sm:p-5">
      <h3 className="px-1 text-lg font-semibold tracking-tight text-foreground">
        {title} <span className="tabular-nums text-muted-foreground">{visits.length}</span>
      </h3>
      <ul className="mt-3 space-y-2">
        {shown.map((visit) => (
          <li key={visit.id} className="rounded-2xl bg-white p-4">
            <p className="text-base font-semibold text-foreground">{visit.patient_name ?? "Patient"}</p>
            <button type="button" onClick={() => onOpenDay(clinicDayOf(visit.starts_at))} className="mt-0.5 cursor-pointer text-left text-base tabular-nums text-primary underline-offset-4 hover:underline">
              {formatMediumDay(clinicDayOf(visit.starts_at))}, {formatTime(visit.starts_at)}
            </button>
            {visit.reason && <p className="mt-1 text-sm text-foreground">{visit.reason}</p>}
            <div className="mt-3">
              <VisitActions visit={visit} busy={busyId === visit.id} onChange={onChange} />
            </div>
          </li>
        ))}
      </ul>
      {visits.length > QUEUE_LENGTH && (
        <button type="button" onClick={() => setAll(!all)} className="mt-2 min-h-11 cursor-pointer px-1 text-sm font-semibold text-primary hover:underline">
          {all ? "Show fewer" : `Show all ${visits.length}`}
        </button>
      )}
    </div>
  );
}
