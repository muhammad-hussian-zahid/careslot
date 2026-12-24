"use client";

import { useEffect, useState } from "react";
import { CalendarClock, Plus, Save, Trash2, UserRoundPlus } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import type { Appointment, AppointmentStatus, Doctor, Specialty } from "@/lib/types";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const weekdayNames = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

const allowedTransitions: Record<AppointmentStatus, AppointmentStatus[]> = {
  pending: ["pending", "confirmed", "cancelled"],
  confirmed: ["confirmed", "completed", "no_show", "cancelled"],
  completed: ["completed"],
  cancelled: ["cancelled"],
  no_show: ["no_show"],
};

type WeeklyHour = {
  weekday: number;
  enabled: boolean;
  start_time: string;
  end_time: string;
};

const createDefaultHours = (weekdaysEnabled: boolean): WeeklyHour[] =>
  weekdayNames.map((_, weekday) => ({
    weekday,
    enabled: weekdaysEnabled && weekday < 5,
    start_time: "09:00",
    end_time: "17:00",
  }));

export default function AdminDashboardPage() {
  const [specialties, setSpecialties] = useState<Specialty[]>([]);
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [newDoctorHours, setNewDoctorHours] = useState(createDefaultHours(true));
  const [editingDoctor, setEditingDoctor] = useState<Doctor | null>(null);
  const [editingHours, setEditingHours] = useState(createDefaultHours(false));
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);

  async function loadDashboard() {
    try {
      const [specialtyData, doctorData, appointmentData] = await Promise.all([
        api.specialties(),
        api.doctors("page=1&page_size=100"),
        api.allAppointments(),
      ]);
      setSpecialties(specialtyData);
      setDoctors(doctorData);
      setAppointments(appointmentData);
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : "Unable to load admin workspace.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadDashboard();
  }, []);

  async function createDoctor(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    if (!specialties.length) {
      toast.error("Create a specialty before adding a doctor.");
      return;
    }
    const availabilityRules = newDoctorHours
      .filter((hours) => hours.enabled)
      .map(({ weekday, start_time, end_time }) => ({ weekday, start_time, end_time }));
    if (!availabilityRules.length) {
      toast.error("Choose at least one working day.");
      return;
    }

    setBusy(true);
    try {
      await api.createDoctor({
        email: String(form.get("email")),
        full_name: String(form.get("name")),
        password: String(form.get("password")),
        specialty_id: Number(form.get("specialty")),
        bio: String(form.get("bio")),
        consultation_minutes: Number(form.get("duration")),
        availability_rules: availabilityRules,
      });
      toast.success("Doctor account and weekly hours created.");
      formElement.reset();
      setNewDoctorHours(createDefaultHours(true));
      await loadDashboard();
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : "Unable to create doctor.");
    } finally {
      setBusy(false);
    }
  }

  async function createSpecialty(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    try {
      await api.createSpecialty(String(form.get("specialtyName")), String(form.get("description")));
      toast.success("Specialty added.");
      formElement.reset();
      await loadDashboard();
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : "Unable to add specialty.");
    }
  }

  async function updateAppointmentStatus(id: number, status: string) {
    try {
      await api.updateAdminAppointment(id, status);
      toast.success("Appointment status updated.");
      await loadDashboard();
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : "Unable to update appointment.");
    }
  }

  async function deactivateDoctor(id: number) {
    try {
      await api.deactivateDoctor(id);
      toast.success("Doctor account deactivated.");
      await loadDashboard();
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : "Unable to deactivate doctor.");
    }
  }

  async function deleteSpecialty(id: number) {
    try {
      await api.deleteSpecialty(id);
      toast.success("Specialty removed.");
      await loadDashboard();
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : "Specialty is still assigned to a doctor.");
    }
  }

  async function openScheduleEditor(doctor: Doctor) {
    setEditingDoctor(doctor);
    setEditingHours(createDefaultHours(false));
    try {
      const savedRules = await api.doctorAvailability(doctor.id);
      setEditingHours(
        createDefaultHours(false).map((day) => {
          const saved = savedRules.find((rule) => rule.weekday === day.weekday);
          return saved
            ? { ...day, enabled: true, start_time: saved.start_time.slice(0, 5), end_time: saved.end_time.slice(0, 5) }
            : day;
        }),
      );
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : "Unable to load clinic hours.");
    }
  }

  async function saveExistingDoctorHours() {
    if (!editingDoctor) return;
    const rules = editingHours
      .filter((hours) => hours.enabled)
      .map(({ weekday, start_time, end_time }) => ({ weekday, start_time, end_time }));
    if (!rules.length) {
      toast.error("Choose at least one working day.");
      return;
    }
    try {
      await api.updateDoctorAvailability(editingDoctor.id, rules);
      toast.success(`Clinic hours saved for ${editingDoctor.full_name}.`);
      setEditingDoctor(null);
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : "Unable to save clinic hours.");
    }
  }

  function updateHours(
    setter: React.Dispatch<React.SetStateAction<WeeklyHour[]>>,
    weekday: number,
    changes: Partial<WeeklyHour>,
  ) {
    setter((current) => current.map((hours) => (hours.weekday === weekday ? { ...hours, ...changes } : hours)));
  }

  const upcomingAppointments = appointments.filter(
    (appointment) =>
      ["pending", "confirmed"].includes(appointment.status) &&
      new Date(appointment.starts_at).getTime() >= Date.now(),
  ).length;

  return (
    <div className="min-h-[80svh] bg-background py-8">
      <div className="mx-auto grid max-w-7xl gap-8 px-5 sm:px-8 lg:grid-cols-[224px_1fr]">
        <aside className="h-fit rounded-2xl border border-border bg-surface p-3 lg:sticky lg:top-24">
          <div className="border-b border-border px-3 pb-3 pt-1">
            <p className="text-xs font-medium text-muted-foreground">Clinic operations</p>
            <p className="mt-0.5 text-sm font-semibold text-foreground">Admin console</p>
          </div>
          <nav className="mt-2 flex gap-1 overflow-auto lg:flex-col" aria-label="Admin sections">
            <a
              href="#appointments"
              className="rounded-xl px-3 py-2 text-sm font-medium text-foreground transition-colors hover:bg-card"
            >
              Appointments
            </a>
            <a
              href="#doctors"
              className="rounded-xl px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-card hover:text-foreground"
            >
              Doctors
            </a>
            <a
              href="#specialties"
              className="rounded-xl px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-card hover:text-foreground"
            >
              Specialties
            </a>
          </nav>
        </aside>

        <div className="min-w-0 space-y-10">
          <div className="border-b border-border pb-6">
            <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
              Admin dashboard
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Manage appointments, onboard clinicians, configure weekly hours, and maintain specialties.
            </p>
          </div>

          <section
            aria-label="Clinic overview"
            className="grid grid-cols-3 divide-x divide-border overflow-hidden rounded-2xl border border-border bg-surface"
          >
            <div className="p-4 sm:px-6 sm:py-5">
              <p className="text-xs font-medium text-muted-foreground">Active doctors</p>
              <p className="mt-1 text-2xl font-bold tabular-nums text-foreground sm:text-3xl">
                {loading ? "0" : doctors.length}
              </p>
            </div>
            <div className="p-4 sm:px-6 sm:py-5">
              <p className="text-xs font-medium text-muted-foreground">Upcoming visits</p>
              <p className="mt-1 text-2xl font-bold tabular-nums text-primary sm:text-3xl">
                {loading ? "0" : upcomingAppointments}
              </p>
            </div>
            <div className="p-4 sm:px-6 sm:py-5">
              <p className="text-xs font-medium text-muted-foreground">Specialties</p>
              <p className="mt-1 text-2xl font-bold tabular-nums text-foreground sm:text-3xl">
                {loading ? "0" : specialties.length}
              </p>
            </div>
          </section>

          <section id="appointments" className="scroll-mt-24">
            <div className="mb-4 flex items-end justify-between gap-3">
              <div>
                <h2 className="text-xl font-bold text-foreground">All appointments</h2>
                <p className="mt-0.5 text-sm text-muted-foreground">
                  Transitions follow the clinic lifecycle; completed, cancelled, and no-show states are final.
                </p>
              </div>
              <span className="text-xs tabular-nums text-muted-foreground">{appointments.length} shown · PKT</span>
            </div>

            {appointments.length ? (
              <div className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface">
                {appointments.map((appointment) => {
                  const options = allowedTransitions[appointment.status] ?? [appointment.status];
                  const isTerminal = options.length <= 1;
                  return (
                    <article
                      key={appointment.id}
                      className="flex flex-col justify-between gap-4 p-4 sm:flex-row sm:items-center sm:px-6"
                    >
                      <div>
                        <div className="flex flex-wrap items-center gap-2.5">
                          <h3 className="text-sm font-semibold tabular-nums text-foreground">
                            Appointment #{appointment.id}
                          </h3>
                          <StatusBadge status={appointment.status} />
                        </div>
                        <p className="mt-1 text-sm text-foreground">
                          {appointment.doctor_name ?? `Doctor #${appointment.doctor_id}`} ·{" "}
                          <span className="text-muted-foreground">
                            {appointment.patient_name ?? `Patient #${appointment.patient_id}`}
                          </span>
                        </p>
                        <p className="mt-0.5 text-xs tabular-nums text-muted-foreground">
                          {new Intl.DateTimeFormat("en", {
                            dateStyle: "medium",
                            timeStyle: "short",
                            timeZone: "Asia/Karachi",
                          }).format(new Date(appointment.starts_at))}
                        </p>
                      </div>

                      <label>
                        <span className="sr-only">Change appointment status</span>
                        <select
                          aria-label={`Appointment ${appointment.id} status`}
                          value={appointment.status}
                          disabled={isTerminal}
                          onChange={(event) => void updateAppointmentStatus(appointment.id, event.target.value)}
                          className="h-10 rounded-xl border border-border bg-card px-3 text-sm capitalize text-foreground focus-visible:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/25 disabled:cursor-not-allowed disabled:opacity-60"
                        >
                          {options.map((statusOption) => (
                            <option key={statusOption} value={statusOption}>
                              {statusOption.replace("_", " ")}
                            </option>
                          ))}
                        </select>
                      </label>
                    </article>
                  );
                })}
              </div>
            ) : (
              <div className="rounded-2xl border border-border bg-surface p-10 text-center text-sm text-muted-foreground">
                No appointments to display.
              </div>
            )}
          </section>

          <section id="doctors" className="scroll-mt-24">
            <div className="mb-4">
              <h2 className="text-xl font-bold text-foreground">Doctors</h2>
              <p className="mt-0.5 text-sm text-muted-foreground">
                Create provider accounts with weekly hours, or edit schedules for active doctors.
              </p>
            </div>

            <div className="grid gap-5 xl:grid-cols-[1.15fr_0.85fr]">
              <div className="rounded-2xl border border-border bg-surface p-5 sm:p-6">
                <h3 className="flex items-center gap-2 text-base font-semibold text-foreground">
                  <UserRoundPlus size={18} className="text-primary" aria-hidden="true" />
                  Create doctor account
                </h3>

                <form className="mt-4 grid gap-3.5 sm:grid-cols-2" onSubmit={createDoctor}>
                  <label>
                    <span className="mb-1 block text-xs font-semibold text-muted-foreground">Full name</span>
                    <Input required name="name" minLength={2} placeholder="Dr. Ayesha Khan" className="bg-card" />
                  </label>
                  <label>
                    <span className="mb-1 block text-xs font-semibold text-muted-foreground">Email</span>
                    <Input required type="email" name="email" placeholder="doctor@careslot.dev" className="bg-card" />
                  </label>
                  <label>
                    <span className="mb-1 block text-xs font-semibold text-muted-foreground">Temporary password</span>
                    <Input required name="password" type="password" minLength={10} placeholder="At least 10 characters" className="bg-card" />
                  </label>
                  <label>
                    <span className="mb-1 block text-xs font-semibold text-muted-foreground">Specialty</span>
                    <select
                      required
                      name="specialty"
                      className="h-11 w-full rounded-xl border border-border bg-card px-3 text-sm text-foreground focus-visible:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/25"
                    >
                      <option value="">Choose specialty</option>
                      {specialties.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    <span className="mb-1 block text-xs font-semibold text-muted-foreground">
                      Visit length (minutes)
                    </span>
                    <Input required type="number" name="duration" min={10} max={180} defaultValue={30} className="bg-card" />
                  </label>
                  <label>
                    <span className="mb-1 block text-xs font-semibold text-muted-foreground">Short profile bio</span>
                    <Input name="bio" placeholder="Area of care and experience" className="bg-card" />
                  </label>

                  <fieldset className="sm:col-span-2">
                    <legend className="mb-2 text-xs font-semibold text-muted-foreground">
                      Weekly clinic hours · Asia/Karachi
                    </legend>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {newDoctorHours.map((hours) => (
                        <div
                          key={hours.weekday}
                          className="grid grid-cols-[minmax(100px,1fr)_1fr_1fr] items-center gap-2 rounded-xl border border-border bg-card p-2"
                        >
                          <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-foreground">
                            <input
                              type="checkbox"
                              checked={hours.enabled}
                              onChange={(event) =>
                                updateHours(setNewDoctorHours, hours.weekday, { enabled: event.target.checked })
                              }
                              className="size-4 accent-primary"
                            />
                            {weekdayNames[hours.weekday]}
                          </label>
                          <Input
                            aria-label={`${weekdayNames[hours.weekday]} start`}
                            type="time"
                            value={hours.start_time}
                            disabled={!hours.enabled}
                            onChange={(event) =>
                              updateHours(setNewDoctorHours, hours.weekday, { start_time: event.target.value })
                            }
                            className="h-9 bg-surface px-2 text-xs tabular-nums"
                          />
                          <Input
                            aria-label={`${weekdayNames[hours.weekday]} end`}
                            type="time"
                            value={hours.end_time}
                            disabled={!hours.enabled}
                            onChange={(event) =>
                              updateHours(setNewDoctorHours, hours.weekday, { end_time: event.target.value })
                            }
                            className="h-9 bg-surface px-2 text-xs tabular-nums"
                          />
                        </div>
                      ))}
                    </div>
                  </fieldset>

                  <div className="sm:col-span-2">
                    <Button disabled={busy}>
                      <Plus size={16} aria-hidden="true" />
                      {busy ? "Creating…" : "Create doctor"}
                    </Button>
                  </div>
                </form>
              </div>

              <div className="h-fit rounded-2xl border border-border bg-surface p-5 sm:p-6">
                <h3 className="text-base font-semibold text-foreground">Provider directory</h3>
                <div className="mt-3 divide-y divide-border">
                  {doctors.map((doctor) => (
                    <div key={doctor.id} className="flex flex-wrap items-center justify-between gap-3 py-3.5">
                      <div>
                        <p className="text-sm font-semibold text-foreground">{doctor.full_name}</p>
                        <p className="text-xs tabular-nums text-muted-foreground">
                          {doctor.specialty_name} · {doctor.consultation_minutes} min visits
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <Button variant="secondary" size="sm" onClick={() => void openScheduleEditor(doctor)}>
                          <CalendarClock size={14} aria-hidden="true" />
                          Set hours
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={`Deactivate ${doctor.full_name}`}
                          title="Deactivate doctor"
                          onClick={() => void deactivateDoctor(doctor.id)}
                        >
                          <Trash2 size={16} aria-hidden="true" />
                        </Button>
                      </div>
                    </div>
                  ))}
                  {!doctors.length && (
                    <p className="py-4 text-sm text-muted-foreground">No active doctors found.</p>
                  )}
                </div>

                {editingDoctor && (
                  <div className="mt-4 border-t border-border pt-4">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h4 className="text-sm font-semibold text-foreground">
                          Weekly hours · {editingDoctor.full_name}
                        </h4>
                        <p className="mt-0.5 text-xs text-muted-foreground">Clinic time Asia/Karachi</p>
                      </div>
                      <Button variant="ghost" size="sm" onClick={() => setEditingDoctor(null)}>
                        Close
                      </Button>
                    </div>
                    <div className="mt-3 grid gap-2 sm:grid-cols-2">
                      {editingHours.map((hours) => (
                        <div
                          key={hours.weekday}
                          className="grid grid-cols-[minmax(100px,1fr)_1fr_1fr] items-center gap-2 rounded-xl border border-border bg-card p-2"
                        >
                          <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-foreground">
                            <input
                              type="checkbox"
                              checked={hours.enabled}
                              onChange={(event) =>
                                updateHours(setEditingHours, hours.weekday, { enabled: event.target.checked })
                              }
                              className="size-4 accent-primary"
                            />
                            {weekdayNames[hours.weekday]}
                          </label>
                          <Input
                            aria-label={`${weekdayNames[hours.weekday]} start`}
                            type="time"
                            value={hours.start_time}
                            disabled={!hours.enabled}
                            onChange={(event) =>
                              updateHours(setEditingHours, hours.weekday, { start_time: event.target.value })
                            }
                            className="h-9 bg-surface px-2 text-xs tabular-nums"
                          />
                          <Input
                            aria-label={`${weekdayNames[hours.weekday]} end`}
                            type="time"
                            value={hours.end_time}
                            disabled={!hours.enabled}
                            onChange={(event) =>
                              updateHours(setEditingHours, hours.weekday, { end_time: event.target.value })
                            }
                            className="h-9 bg-surface px-2 text-xs tabular-nums"
                          />
                        </div>
                      ))}
                    </div>
                    <Button size="sm" className="mt-3" onClick={() => void saveExistingDoctorHours()}>
                      <Save size={14} aria-hidden="true" />
                      Save hours
                    </Button>
                  </div>
                )}
              </div>
            </div>
          </section>

          <section id="specialties" className="scroll-mt-24">
            <div className="mb-4">
              <h2 className="text-xl font-bold text-foreground">Specialties</h2>
              <p className="mt-0.5 text-sm text-muted-foreground">
                Departments shown in the public directory.
              </p>
            </div>

            <div className="grid gap-5 md:grid-cols-[0.8fr_1.2fr]">
              <div className="h-fit rounded-2xl border border-border bg-surface p-5 sm:p-6">
                <h3 className="text-base font-semibold text-foreground">Add specialty</h3>
                <form onSubmit={createSpecialty} className="mt-4 space-y-3.5">
                  <label className="block">
                    <span className="mb-1 block text-xs font-semibold text-muted-foreground">Name</span>
                    <Input required name="specialtyName" minLength={2} maxLength={100} placeholder="Cardiology" className="bg-card" />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-xs font-semibold text-muted-foreground">Description</span>
                    <Input name="description" placeholder="Heart and cardiovascular care" className="bg-card" />
                  </label>
                  <Button variant="secondary">
                    <Plus size={16} aria-hidden="true" />
                    Add specialty
                  </Button>
                </form>
              </div>

              <div className="rounded-2xl border border-border bg-surface p-5 sm:p-6">
                <h3 className="text-base font-semibold text-foreground">Directory specialties</h3>
                <div className="mt-3 divide-y divide-border">
                  {specialties.map((specialty) => (
                    <div key={specialty.id} className="flex items-center justify-between gap-3 py-3.5">
                      <div>
                        <p className="text-sm font-semibold text-foreground">{specialty.name}</p>
                        <p className="text-xs text-muted-foreground">{specialty.description}</p>
                      </div>
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`Delete ${specialty.name}`}
                        title="Delete specialty"
                        onClick={() => void deleteSpecialty(specialty.id)}
                      >
                        <Trash2 size={16} aria-hidden="true" />
                      </Button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}