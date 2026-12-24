"use client";

import { useEffect, useState } from "react";
import { Check, Plus, Save, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import type { Appointment, TimeOff } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";

type Rule = { weekday: number; enabled: boolean; start_time: string; end_time: string };
const weekDays = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const initialRules = weekDays.map((_, weekday) => ({
  weekday,
  enabled: weekday < 5,
  start_time: "09:00",
  end_time: "17:00",
}));

export default function DoctorDashboardPage() {
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [timeOff, setTimeOff] = useState<TimeOff[]>([]);
  const [rules, setRules] = useState<Rule[]>(initialRules);
  const [statusFilter, setStatusFilter] = useState<"all" | "pending" | "confirmed" | "completed">("all");
  const [timeOffStart, setTimeOffStart] = useState("");
  const [timeOffEnd, setTimeOffEnd] = useState("");
  const [timeOffReason, setTimeOffReason] = useState("");
  const [loading, setLoading] = useState(true);
  const [savingSchedule, setSavingSchedule] = useState(false);

  async function load() {
    try {
      const [appointmentData, scheduleData, timeOffData] = await Promise.all([
        api.appointments("page=1&page_size=100"),
        api.availability(),
        api.timeOff(),
      ]);
      setAppointments(appointmentData);
      setTimeOff(timeOffData);
      setRules(
        initialRules.map((item) => {
          const saved = scheduleData.find((rule) => rule.weekday === item.weekday);
          return saved
            ? { ...item, enabled: true, start_time: saved.start_time.slice(0, 5), end_time: saved.end_time.slice(0, 5) }
            : { ...item, enabled: false };
        }),
      );
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : "Unable to load doctor workspace.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function saveRules() {
    const activeRules = rules
      .filter((rule) => rule.enabled)
      .map(({ weekday, start_time, end_time }) => ({ weekday, start_time, end_time }));
    if (!activeRules.length) {
      toast.error("Enable at least one working day.");
      return;
    }
    setSavingSchedule(true);
    try {
      await api.saveAvailability(activeRules);
      toast.success("Weekly schedule saved.");
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : "Unable to save schedule.");
    } finally {
      setSavingSchedule(false);
    }
  }

  async function addTimeOff(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    try {
      await api.addTimeOff(`${timeOffStart}:00+05:00`, `${timeOffEnd}:00+05:00`, timeOffReason);
      toast.success("Time off added.");
      setTimeOffStart("");
      setTimeOffEnd("");
      setTimeOffReason("");
      setTimeOff(await api.timeOff());
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : "Unable to add time off.");
    }
  }

  async function removeTimeOff(id: number) {
    try {
      await api.deleteTimeOff(id);
      setTimeOff(await api.timeOff());
      toast.success("Time off removed.");
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : "Unable to remove time off.");
    }
  }

  async function updateStatus(appointmentId: number, status: string) {
    try {
      await api.updateAppointment(appointmentId, status);
      toast.success(`Appointment marked ${status.replace("_", " ")}.`);
      await load();
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : "Unable to update appointment.");
    }
  }

  const pendingCount = appointments.filter((a) => a.status === "pending").length;
  const confirmedCount = appointments.filter((a) => a.status === "confirmed").length;
  const completedCount = appointments.filter((a) => a.status === "completed").length;

  const filteredAppointments = appointments.filter((a) =>
    statusFilter === "all" ? true : a.status === statusFilter,
  );

  return (
    <div className="min-h-[80svh] bg-background py-8">
      <div className="mx-auto grid max-w-7xl gap-8 px-5 sm:px-8 lg:grid-cols-[224px_1fr]">
        <aside className="h-fit rounded-2xl border border-border bg-surface p-3 lg:sticky lg:top-24">
          <div className="border-b border-border px-3 pb-3 pt-1">
            <p className="text-xs font-medium text-muted-foreground">Clinician workspace</p>
            <p className="mt-0.5 text-sm font-semibold text-foreground">Practice schedule</p>
          </div>
          <nav className="mt-2 flex gap-1 overflow-auto lg:flex-col" aria-label="Doctor workspace sections">
            <a
              href="#appointments"
              className="flex items-center justify-between rounded-xl px-3 py-2 text-sm font-medium text-foreground transition-colors hover:bg-card"
            >
              <span>Appointments</span>
              {pendingCount > 0 && (
                <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold tabular-nums text-amber-900">
                  {pendingCount}
                </span>
              )}
            </a>
            <a
              href="#schedule"
              className="rounded-xl px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-card hover:text-foreground"
            >
              Weekly hours
            </a>
            <a
              href="#time-off"
              className="rounded-xl px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-card hover:text-foreground"
            >
              Time off
            </a>
          </nav>
        </aside>

        <div className="min-w-0 space-y-10">
          <div className="border-b border-border pb-6">
            <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
              Doctor workspace
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              {pendingCount > 0
                ? `${pendingCount} pending ${pendingCount === 1 ? "request awaits" : "requests await"} confirmation.`
                : "Your appointment queue and recurring clinic hours in Asia/Karachi."}
            </p>
          </div>

          <section
            aria-label="Queue summary"
            className="grid grid-cols-3 divide-x divide-border overflow-hidden rounded-2xl border border-border bg-surface"
          >
            <div className="p-4 sm:px-6 sm:py-5">
              <p className="text-xs font-medium text-muted-foreground">Pending review</p>
              <p className="mt-1 text-2xl font-bold tabular-nums text-primary sm:text-3xl">
                {loading ? "0" : pendingCount}
              </p>
            </div>
            <div className="p-4 sm:px-6 sm:py-5">
              <p className="text-xs font-medium text-muted-foreground">Confirmed</p>
              <p className="mt-1 text-2xl font-bold tabular-nums text-foreground sm:text-3xl">
                {loading ? "0" : confirmedCount}
              </p>
            </div>
            <div className="p-4 sm:px-6 sm:py-5">
              <p className="text-xs font-medium text-muted-foreground">Completed</p>
              <p className="mt-1 text-2xl font-bold tabular-nums text-foreground sm:text-3xl">
                {loading ? "0" : completedCount}
              </p>
            </div>
          </section>

          <section id="appointments" className="scroll-mt-24">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
              <div className="flex gap-5" role="tablist" aria-label="Filter clinic appointments">
                {(
                  [
                    ["all", "All"],
                    ["pending", "Pending"],
                    ["confirmed", "Confirmed"],
                    ["completed", "Completed"],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    role="tab"
                    aria-selected={statusFilter === key}
                    onClick={() => setStatusFilter(key)}
                    className={`cursor-pointer border-b-2 pb-1 text-sm font-semibold transition-colors ${
                      statusFilter === key
                        ? "border-primary text-primary"
                        : "border-transparent text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <span className="text-xs text-muted-foreground">Asia/Karachi</span>
            </div>

            {loading ? (
              <div className="h-32 rounded-2xl bg-surface" />
            ) : filteredAppointments.length ? (
              <div className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface">
                {filteredAppointments.map((appointment) => (
                  <article
                    key={appointment.id}
                    className="flex flex-col justify-between gap-4 p-4 sm:flex-row sm:items-center sm:px-6 sm:py-5"
                  >
                    <div>
                      <div className="flex flex-wrap items-center gap-2.5">
                        <h2 className="text-base font-semibold text-foreground">
                          {appointment.patient_name ?? "Patient"}
                        </h2>
                        <StatusBadge status={appointment.status} />
                      </div>
                      <p className="mt-1 text-sm tabular-nums text-muted-foreground">
                        {new Intl.DateTimeFormat("en", {
                          dateStyle: "medium",
                          timeStyle: "short",
                          timeZone: "Asia/Karachi",
                        }).format(new Date(appointment.starts_at))}
                      </p>
                      {appointment.reason && (
                        <p className="mt-1 text-sm text-muted-foreground">{appointment.reason}</p>
                      )}
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {appointment.status === "pending" && (
                        <Button size="sm" onClick={() => void updateStatus(appointment.id, "confirmed")}>
                          <Check size={14} aria-hidden="true" />
                          Confirm
                        </Button>
                      )}
                      {appointment.status === "confirmed" && (
                        <>
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => void updateStatus(appointment.id, "completed")}
                          >
                            Complete
                          </Button>
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => void updateStatus(appointment.id, "no_show")}
                          >
                            No-show
                          </Button>
                        </>
                      )}
                      {["pending", "confirmed"].includes(appointment.status) && (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => void updateStatus(appointment.id, "cancelled")}
                        >
                          Cancel
                        </Button>
                      )}
                    </div>
                  </article>
                ))}
              </div>
            ) : (
              <div className="rounded-2xl border border-border bg-surface p-10 text-center text-sm text-muted-foreground">
                No appointments match this filter.
              </div>
            )}
          </section>

          <section id="schedule" className="scroll-mt-24">
            <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2 className="text-xl font-bold text-foreground">Weekly schedule</h2>
                <p className="mt-0.5 text-sm text-muted-foreground">
                  Set non-overlapping recurring clinic hours in Asia/Karachi.
                </p>
              </div>
              <Button disabled={savingSchedule} onClick={() => void saveRules()}>
                <Save size={15} aria-hidden="true" />
                {savingSchedule ? "Saving…" : "Save hours"}
              </Button>
            </div>

            <div className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface px-4 sm:px-6">
              {rules.map((rule) => (
                <div
                  key={rule.weekday}
                  className="grid grid-cols-[1fr_auto_auto] items-center gap-3 py-3.5 sm:grid-cols-[150px_1fr_140px_140px] sm:gap-4"
                >
                  <label className="flex cursor-pointer items-center gap-2.5 text-sm font-semibold text-foreground">
                    <input
                      type="checkbox"
                      checked={rule.enabled}
                      onChange={(event) =>
                        setRules((current) =>
                          current.map((item) =>
                            item.weekday === rule.weekday
                              ? { ...item, enabled: event.target.checked }
                              : item,
                          ),
                        )
                      }
                      className="size-4 accent-primary"
                    />
                    {weekDays[rule.weekday]}
                  </label>
                  <span className="hidden text-xs font-medium text-muted-foreground sm:block">
                    {rule.enabled ? "Open for booking" : "Closed"}
                  </span>
                  <Input
                    aria-label={`${weekDays[rule.weekday]} start time`}
                    type="time"
                    value={rule.start_time}
                    disabled={!rule.enabled}
                    onChange={(event) =>
                      setRules((current) =>
                        current.map((item) =>
                          item.weekday === rule.weekday ? { ...item, start_time: event.target.value } : item,
                        ),
                      )
                    }
                    className="h-10 bg-card tabular-nums"
                  />
                  <Input
                    aria-label={`${weekDays[rule.weekday]} end time`}
                    type="time"
                    value={rule.end_time}
                    disabled={!rule.enabled}
                    onChange={(event) =>
                      setRules((current) =>
                        current.map((item) =>
                          item.weekday === rule.weekday ? { ...item, end_time: event.target.value } : item,
                        ),
                      )
                    }
                    className="h-10 bg-card tabular-nums"
                  />
                </div>
              ))}
            </div>
          </section>

          <section id="time-off" className="scroll-mt-24">
            <div className="mb-4">
              <h2 className="text-xl font-bold text-foreground">Time off</h2>
              <p className="mt-0.5 text-sm text-muted-foreground">
                Block specific date ranges from patient slot generation.
              </p>
            </div>

            <div className="rounded-2xl border border-border bg-surface p-5 sm:p-6">
              <form className="grid gap-4 sm:grid-cols-2" onSubmit={addTimeOff}>
                <label>
                  <span className="mb-1.5 block text-xs font-semibold text-muted-foreground">Starts (PKT)</span>
                  <Input
                    required
                    type="datetime-local"
                    value={timeOffStart}
                    onChange={(event) => setTimeOffStart(event.target.value)}
                    className="bg-card"
                  />
                </label>
                <label>
                  <span className="mb-1.5 block text-xs font-semibold text-muted-foreground">Ends (PKT)</span>
                  <Input
                    required
                    type="datetime-local"
                    value={timeOffEnd}
                    onChange={(event) => setTimeOffEnd(event.target.value)}
                    className="bg-card"
                  />
                </label>
                <label className="sm:col-span-2">
                  <span className="mb-1.5 block text-xs font-semibold text-muted-foreground">
                    Note (optional)
                  </span>
                  <Input
                    value={timeOffReason}
                    onChange={(event) => setTimeOffReason(event.target.value)}
                    maxLength={250}
                    placeholder="Annual leave, conference, or clinic closure"
                    className="bg-card"
                  />
                </label>
                <div className="sm:col-span-2">
                  <Button type="submit" variant="secondary">
                    <Plus size={16} aria-hidden="true" />
                    Add time off
                  </Button>
                </div>
              </form>

              {timeOff.length > 0 && (
                <div className="mt-6 divide-y divide-border border-t border-border">
                  {timeOff.map((item) => (
                    <div key={item.id} className="flex items-center justify-between gap-3 py-3.5">
                      <div>
                        <p className="text-sm font-semibold tabular-nums text-foreground">
                          {new Intl.DateTimeFormat("en", {
                            dateStyle: "medium",
                            timeStyle: "short",
                            timeZone: "Asia/Karachi",
                          }).format(new Date(item.starts_at))}{" "}
                          to{" "}
                          {new Intl.DateTimeFormat("en", {
                            dateStyle: "short",
                            timeStyle: "short",
                            timeZone: "Asia/Karachi",
                          }).format(new Date(item.ends_at))}
                        </p>
                        {item.reason && <p className="text-xs text-muted-foreground">{item.reason}</p>}
                      </div>
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label="Remove time off"
                        title="Remove time off"
                        onClick={() => void removeTimeOff(item.id)}
                      >
                        <Trash2 size={16} aria-hidden="true" />
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}