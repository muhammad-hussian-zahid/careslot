"use client";

import { useEffect, useState } from "react";
import { Check, Plus, Save, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { api, errorMessage } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import type { Appointment, AppointmentStatus, TimeOff, User } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/select";
import { useConfirm } from "@/components/confirm-dialog";
import {
  defaultWeeklyHours,
  hoursFromRules,
  rulesFromHours,
  validateWeeklyHours,
  WeeklyHoursEditor,
  type WeeklyHour,
} from "@/components/weekly-hours-editor";
import { EmptyState, RoleGate, SectionHeading, Skeleton, StatStrip, WorkspaceShell } from "@/components/workspace";

type Filter = "all" | "pending" | "confirmed" | "completed";

export default function DoctorPage() {
  return <RoleGate role="doctor">{(user) => <DoctorWorkspace user={user} />}</RoleGate>;
}

function DoctorWorkspace({ user }: { user: User }) {
  const confirm = useConfirm();
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [timeOff, setTimeOff] = useState<TimeOff[]>([]);
  const [hours, setHours] = useState<WeeklyHour[]>(() => defaultWeeklyHours(true));
  const [filter, setFilter] = useState<Filter>("all");
  const [loading, setLoading] = useState(true);
  const [savingSchedule, setSavingSchedule] = useState(false);
  const [updatingId, setUpdatingId] = useState<number | null>(null);
  const [timeOffStart, setTimeOffStart] = useState("");
  const [timeOffEnd, setTimeOffEnd] = useState("");
  const [timeOffReason, setTimeOffReason] = useState("");
  const [addingTimeOff, setAddingTimeOff] = useState(false);

  async function loadAppointments() {
    setAppointments(await api.appointments("page=1&page_size=100"));
  }

  useEffect(() => {
    let active = true;
    Promise.all([api.appointments("page=1&page_size=100"), api.availability(), api.timeOff()])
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
      await api.addTimeOff(`${timeOffStart}:00+05:00`, `${timeOffEnd}:00+05:00`, timeOffReason.trim());
      toast.success("Time off added. Those hours are hidden from patients.");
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

  async function updateStatus(appointment: Appointment, status: AppointmentStatus, label: string) {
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

  const count = (status: AppointmentStatus) => appointments.filter((a) => a.status === status).length;
  const pendingCount = count("pending");
  const visible = appointments.filter((a) => (filter === "all" ? true : a.status === filter));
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
          { label: "Waiting to confirm", value: pendingCount, tone: "primary" },
          { label: "Confirmed", value: count("confirmed") },
          { label: "Completed", value: count("completed") },
        ]}
      />

      <section id="appointments" aria-labelledby="visits-title">
        <SectionHeading
          id="visits-title"
          title="Visits"
          description="Times are clinic time, Asia/Karachi."
          action={
            <div className="flex max-w-full overflow-x-auto rounded-full bg-surface p-1 [scrollbar-width:none]" role="group" aria-label="Show visits">
              {(
                [
                  ["all", "All"],
                  ["pending", "To confirm"],
                  ["confirmed", "Confirmed"],
                  ["completed", "Completed"],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  aria-pressed={filter === key}
                  onClick={() => setFilter(key)}
                  className={`min-h-9 shrink-0 cursor-pointer rounded-full px-4 text-sm font-semibold transition-colors duration-200 ${
                    filter === key ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          }
        />

        {loading ? (
          <Skeleton className="h-48" />
        ) : visible.length ? (
          <ul className="divide-y divide-border/70 overflow-hidden rounded-2xl bg-surface">
            {visible.map((appointment) => {
              const busy = updatingId === appointment.id;
              return (
                <li key={appointment.id} className="flex flex-col justify-between gap-4 p-4 sm:flex-row sm:items-center sm:px-6 sm:py-5">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <h3 className="text-base font-semibold text-foreground">{appointment.patient_name ?? "Patient"}</h3>
                      <StatusBadge status={appointment.status} />
                    </div>
                    <p className="mt-1 text-sm tabular-nums text-muted-foreground">{formatDateTime(appointment.starts_at)}</p>
                    {appointment.reason && <p className="mt-1 max-w-xl text-sm text-foreground">{appointment.reason}</p>}
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {appointment.status === "pending" && (
                      <Button size="sm" disabled={busy} onClick={() => void updateStatus(appointment, "confirmed", "confirmed")}>
                        <Check size={14} aria-hidden="true" />
                        Confirm
                      </Button>
                    )}
                    {appointment.status === "confirmed" && (
                      <>
                        <Button size="sm" disabled={busy} onClick={() => void updateStatus(appointment, "completed", "marked completed")}>
                          Mark completed
                        </Button>
                        <Button size="sm" variant="secondary" disabled={busy} onClick={() => void updateStatus(appointment, "no_show", "marked no-show")}>
                          No-show
                        </Button>
                      </>
                    )}
                    {(appointment.status === "pending" || appointment.status === "confirmed") && (
                      <Button size="sm" variant="ghost" disabled={busy} onClick={() => void updateStatus(appointment, "cancelled", "cancelled")}>
                        Cancel
                      </Button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <EmptyState
            title={filter === "all" ? "No visits booked yet" : "Nothing in this view"}
            body="Patients book against your weekly hours. New requests show up here to confirm."
          />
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
