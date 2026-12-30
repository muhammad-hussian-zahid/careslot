"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { CalendarClock, Plus, Save, Search, Trash2, UserRoundPlus, X } from "lucide-react";
import { toast } from "sonner";
import { api, errorMessage } from "@/lib/api";
import { clinicDayOf, clinicTodayIso, formatDateTime, statusLabel } from "@/lib/format";
import type { Appointment, AppointmentStatus, Doctor, Specialty } from "@/lib/types";
import { StatusBadge } from "@/components/ui/badge";
import { Segmented } from "@/components/ui/segmented";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, Select } from "@/components/ui/select";
import { isUpcoming, nextStatuses } from "@/lib/visits";
import { BoardKey, ClinicBoard } from "@/components/clinic-board";
import { useConfirm } from "@/components/confirm-dialog";
import { VisitActions } from "@/components/day-agenda";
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

const FINAL: AppointmentStatus[] = ["completed", "cancelled", "no_show"];

const LIST_STEP = 20;

type AppointmentView = "upcoming" | "all" | "past";

export default function AdminPage() {
  return <RoleGate role="admin">{() => <AdminWorkspace />}</RoleGate>;
}

function AdminWorkspace() {
  const confirm = useConfirm();
  const [specialties, setSpecialties] = useState<Specialty[]>([]);
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [loading, setLoading] = useState(true);
  const [view, setView] = useState<AppointmentView>("upcoming");
  const [day, setDay] = useState(() => clinicTodayIso());
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(LIST_STEP);
  const [updatingId, setUpdatingId] = useState<number | null>(null);

  const [newHours, setNewHours] = useState<WeeklyHour[]>(() => defaultWeeklyHours(true));
  const [creating, setCreating] = useState(false);
  const [addingSpecialty, setAddingSpecialty] = useState(false);

  const [editingDoctor, setEditingDoctor] = useState<Doctor | null>(null);
  const [editingHours, setEditingHours] = useState<WeeklyHour[] | null>(null);
  const [savingHours, setSavingHours] = useState(false);
  const editorHeadingRef = useRef<HTMLHeadingElement>(null);

  async function loadDashboard() {
    try {
      const [specialtyData, doctorData, appointmentData] = await Promise.all([
        api.specialties(),
        api.doctors("page=1&page_size=100"),
        api.clinicVisits(),
      ]);
      setSpecialties(specialtyData);
      setDoctors(doctorData);
      setAppointments(appointmentData);
    } catch (reason) {
      toast.error(errorMessage(reason, "Unable to load the admin console."));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadDashboard();
  }, []);

  useEffect(() => {
    if (editingDoctor) editorHeadingRef.current?.focus();
  }, [editingDoctor]);

  async function createDoctor(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    if (!specialties.length) {
      toast.error("Add a specialty before creating a doctor.");
      return;
    }
    const problem = validateWeeklyHours(newHours);
    if (problem) {
      toast.error(problem);
      return;
    }
    setCreating(true);
    try {
      await api.createDoctor({
        email: String(form.get("email")).trim(),
        full_name: String(form.get("name")).trim(),
        password: String(form.get("password")),
        specialty_id: Number(form.get("specialty")),
        bio: String(form.get("bio") ?? "").trim(),
        consultation_minutes: Number(form.get("duration")),
        availability_rules: rulesFromHours(newHours),
      });
      toast.success("Doctor created with weekly hours.");
      formElement.reset();
      setNewHours(defaultWeeklyHours(true));
      await loadDashboard();
    } catch (reason) {
      toast.error(errorMessage(reason, "Unable to create the doctor."));
    } finally {
      setCreating(false);
    }
  }

  async function createSpecialty(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    setAddingSpecialty(true);
    try {
      await api.createSpecialty(String(form.get("specialtyName")).trim(), String(form.get("description") ?? "").trim());
      toast.success("Specialty added.");
      formElement.reset();
      await loadDashboard();
    } catch (reason) {
      toast.error(errorMessage(reason, "Unable to add the specialty."));
    } finally {
      setAddingSpecialty(false);
    }
  }

  async function changeStatus(appointment: Appointment, status: AppointmentStatus) {
    if (FINAL.includes(status)) {
      const ok = await confirm({
        title: `Mark appointment #${appointment.id} as ${statusLabel(status).toLowerCase()}?`,
        body: "This is a final status. It can't be changed afterwards.",
        confirmLabel: `Mark ${statusLabel(status).toLowerCase()}`,
        destructive: status !== "completed",
      });
      if (!ok) return;
    }
    setUpdatingId(appointment.id);
    try {
      await api.updateAdminAppointment(appointment.id, status);
      toast.success(`Appointment #${appointment.id} marked ${statusLabel(status).toLowerCase()}.`);
      await loadDashboard();
    } catch (reason) {
      toast.error(errorMessage(reason, "Unable to update the appointment."));
    } finally {
      setUpdatingId(null);
    }
  }

  async function deactivateDoctor(doctor: Doctor) {
    const ok = await confirm({
      title: `Deactivate ${doctor.full_name}?`,
      body: "They can no longer sign in or receive bookings. Their appointment history is kept.",
      confirmLabel: "Deactivate doctor",
      destructive: true,
    });
    if (!ok) return;
    try {
      await api.deactivateDoctor(doctor.id);
      toast.success(`${doctor.full_name} deactivated.`);
      if (editingDoctor?.id === doctor.id) closeEditor();
      await loadDashboard();
    } catch (reason) {
      toast.error(errorMessage(reason, "Unable to deactivate the doctor."));
    }
  }

  async function deleteSpecialty(specialty: Specialty) {
    const ok = await confirm({
      title: `Delete ${specialty.name}?`,
      body: "It will disappear from the public directory. Specialties still assigned to a doctor can't be deleted.",
      confirmLabel: "Delete specialty",
      destructive: true,
    });
    if (!ok) return;
    try {
      await api.deleteSpecialty(specialty.id);
      toast.success(`${specialty.name} deleted.`);
      await loadDashboard();
    } catch (reason) {
      toast.error(errorMessage(reason, "This specialty is still assigned to a doctor."));
    }
  }

  async function openScheduleEditor(doctor: Doctor) {
    setEditingDoctor(doctor);
    setEditingHours(null);
    try {
      setEditingHours(hoursFromRules(await api.doctorAvailability(doctor.id)));
    } catch (reason) {
      toast.error(errorMessage(reason, "Unable to load clinic hours."));
      setEditingDoctor(null);
    }
  }

  function closeEditor() {
    setEditingDoctor(null);
    setEditingHours(null);
  }

  async function saveExistingDoctorHours() {
    if (!editingDoctor || !editingHours) return;
    const problem = validateWeeklyHours(editingHours);
    if (problem) {
      toast.error(problem);
      return;
    }
    setSavingHours(true);
    try {
      await api.updateDoctorAvailability(editingDoctor.id, rulesFromHours(editingHours));
      toast.success(`Hours saved for ${editingDoctor.full_name}.`);
      closeEditor();
    } catch (reason) {
      toast.error(errorMessage(reason, "Unable to save clinic hours."));
    } finally {
      setSavingHours(false);
    }
  }

  const isActive = (a: Appointment) => a.status === "pending" || a.status === "confirmed";
  const upcomingCount = appointments.filter((a) => isUpcoming(a)).length;
  const needle = query.trim().toLowerCase();
  const visibleAppointments = appointments.filter(
    (a) =>
      (view === "all" || (view === "upcoming") === isActive(a)) &&
      (!needle || `${a.patient_name ?? ""} ${a.doctor_name ?? ""}`.toLowerCase().includes(needle)),
  );
  const standing = useMemo(() => appointments.filter((a) => a.status !== "cancelled"), [appointments]);
  const counts = useMemo(() => countByDay(standing.map((a) => clinicDayOf(a.starts_at))), [standing]);
  const dayVisits = useMemo(() => standing.filter((a) => clinicDayOf(a.starts_at) === day), [standing, day]);
  const selected = dayVisits.find((a) => a.id === selectedId);

  return (
    <WorkspaceShell
      area="Admin console"
      title="Clinic operations"
      description="Review every booking, onboard doctors with their weekly hours, and keep the specialty directory current."
      nav={[
        { id: "today", label: "Clinic day" },
        { id: "appointments", label: "Appointments", badge: appointments.filter((a) => a.status === "pending" && isUpcoming(a)).length },
        { id: "doctors", label: "Doctors" },
        { id: "specialties", label: "Specialties" },
      ]}
    >
      <StatStrip
        loading={loading}
        items={[
          { label: "Active doctors", value: doctors.length },
          { label: "Upcoming visits", value: upcomingCount, tone: "primary" },
          { label: "Specialties", value: specialties.length },
        ]}
      />

      <section id="today" aria-labelledby="today-title">
        <SectionHeading id="today-title" title="Clinic day" description="Every doctor on one clock. Choose a visit to see it and act on it." action={<BoardKey />} />
        {loading ? (
          <Skeleton className="h-96" />
        ) : (
          <>
            <DayStrip
              day={day}
              counts={counts}
              onChange={(next) => {
                setDay(next);
                setSelectedId(null);
              }}
            />
            <div className="mt-6" key={day}>
              <ClinicBoard doctors={doctors} visits={dayVisits} isToday={day === clinicTodayIso()} selectedId={selectedId} onSelect={setSelectedId} />
            </div>
            {selected && (
              <div key={selected.id} className="ticket-in mt-4 flex flex-col justify-between gap-4 rounded-2xl bg-[#dce9f4] p-5 sm:flex-row sm:items-center sm:px-7" aria-live="polite">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <h3 className="text-xl font-semibold tracking-tight text-foreground">{selected.patient_name ?? "Patient"}</h3>
                    <StatusBadge status={selected.status} />
                  </div>
                  <p className="mt-1 text-base text-foreground">
                    {formatDateTime(selected.starts_at)} with {selected.doctor_name}
                  </p>
                  {selected.reason && <p className="mt-1 text-base text-foreground">{selected.reason}</p>}
                </div>
                <VisitActions visit={selected} busy={updatingId === selected.id} onChange={(visit, status) => void changeStatus(visit, status)} />
              </div>
            )}
          </>
        )}
      </section>

      <section id="appointments" aria-labelledby="appointments-title">
        <SectionHeading
          id="appointments-title"
          title="Appointments"
          description="Completed, cancelled and no-show are final statuses."
          action={
            <Segmented
              label="Show appointments"
              options={[["upcoming", "Active"], ["past", "Closed"], ["all", "All"]] as const}
              value={view}
              onChange={(next) => {
                setView(next);
                setLimit(LIST_STEP);
              }}
            />
          }
        />

        <label className="mb-3 flex max-w-md items-center gap-2 rounded-full bg-surface pl-4 focus-within:ring-2 focus-within:ring-primary">
          <Search size={17} className="shrink-0 text-muted-foreground" aria-hidden="true" />
          <input
            type="search"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setLimit(LIST_STEP);
            }}
            aria-label="Find an appointment by patient or doctor"
            placeholder="Patient or doctor"
            className="h-12 min-w-0 flex-1 bg-transparent pr-4 text-base text-foreground placeholder:text-muted-foreground focus:outline-none"
          />
        </label>

        {loading ? (
          <Skeleton className="h-64" />
        ) : visibleAppointments.length ? (
          <>
          <ul className="divide-y divide-border/70 overflow-hidden rounded-2xl bg-surface">
            {visibleAppointments.slice(0, limit).map((appointment) => {
              const options = nextStatuses(appointment);
              const updating = updatingId === appointment.id;
              return (
                <li key={appointment.id} className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <h3 className="text-base font-semibold text-foreground">
                        {appointment.patient_name ?? `Patient #${appointment.patient_id}`}
                      </h3>
                      <StatusBadge status={appointment.status} />
                    </div>
                    <p className="mt-1 text-sm text-foreground">
                      with {appointment.doctor_name ?? `Doctor #${appointment.doctor_id}`}
                      <span className="text-muted-foreground">, booking #{appointment.id}</span>
                    </p>
                    <p className="mt-0.5 text-sm tabular-nums text-muted-foreground">{formatDateTime(appointment.starts_at)}</p>
                  </div>

                  {options.length ? (
                    <Select
                      aria-label={`Change status of appointment ${appointment.id}`}
                      value=""
                      disabled={updating}
                      onChange={(event) => void changeStatus(appointment, event.target.value as AppointmentStatus)}
                      wrapperClassName="sm:w-48"
                      className="bg-card"
                    >
                      <option value="" disabled>
                        {updating ? "Updating…" : "Change status"}
                      </option>
                      {options.map((option) => (
                        <option key={option} value={option}>
                          Mark {statusLabel(option).toLowerCase()}
                        </option>
                      ))}
                    </Select>
                  ) : (
                    <span className="text-sm text-muted-foreground">Final status</span>
                  )}
                </li>
              );
            })}
          </ul>
          {visibleAppointments.length > limit && (
            <Button variant="secondary" className="mt-3" onClick={() => setLimit(limit + LIST_STEP)}>
              Show {Math.min(LIST_STEP, visibleAppointments.length - limit)} more
            </Button>
          )}
          </>
        ) : needle ? (
          <EmptyState title={`Nothing matches "${query.trim()}"`} body="Check the spelling, or switch to All to search closed appointments too." />
        ) : (
          <EmptyState
            title={view === "upcoming" ? "No active appointments" : view === "past" ? "No closed appointments yet" : "No appointments yet"}
            body="New patient bookings appear here as soon as they're requested."
          />
        )}
      </section>

      <section id="doctors" aria-labelledby="doctors-title">
        <SectionHeading id="doctors-title" title="Doctors" description="Create doctor accounts with weekly hours, or update hours for an active doctor." />

        <div className="grid gap-5 xl:grid-cols-[minmax(0,1.2fr)_minmax(0,0.8fr)]">
          <div className="rounded-3xl bg-surface p-5 sm:p-7">
            <h3 className="flex items-center gap-2.5 text-lg font-bold text-foreground">
              <UserRoundPlus size={20} className="text-primary" aria-hidden="true" />
              New doctor account
            </h3>

            <form className="mt-5 grid gap-4 sm:grid-cols-2" onSubmit={createDoctor}>
              <Field label="Full name">
                <Input required name="name" minLength={2} maxLength={160} autoComplete="off" placeholder="Dr. Ayesha Khan" className="bg-card" />
              </Field>
              <Field label="Email">
                <Input required type="email" name="email" autoComplete="off" placeholder="doctor@careslot.dev" className="bg-card" />
              </Field>
              <Field label="Temporary password" hint="At least 10 characters. Share it with the doctor privately.">
                <Input required name="password" type="password" minLength={10} autoComplete="new-password" className="bg-card" />
              </Field>
              <Field label="Specialty">
                <Select required name="specialty" defaultValue="" className="bg-card">
                  <option value="" disabled>
                    {specialties.length ? "Choose a specialty" : "Add a specialty first"}
                  </option>
                  {specialties.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Visit length (minutes)">
                <Input required type="number" name="duration" min={10} max={180} step={5} defaultValue={30} className="bg-card tabular-nums" />
              </Field>
              <Field label="Short bio">
                <Input name="bio" maxLength={500} placeholder="Area of care and experience" className="bg-card" />
              </Field>

              <fieldset className="min-w-0 sm:col-span-2">
                <legend className="mb-2 text-sm font-semibold text-foreground">Weekly clinic hours (Asia/Karachi)</legend>
                <WeeklyHoursEditor idPrefix="new-doctor" value={newHours} onChange={setNewHours} disabled={creating} />
              </fieldset>

              <div className="sm:col-span-2">
                <Button size="lg" disabled={creating}>
                  <Plus size={16} aria-hidden="true" />
                  {creating ? "Creating doctor…" : "Create doctor"}
                </Button>
              </div>
            </form>
          </div>

          <div className="h-fit rounded-3xl bg-surface p-5 sm:p-7">
            <h3 className="text-lg font-bold text-foreground">Active doctors</h3>
            {loading ? (
              <div className="mt-4 space-y-3">
                <Skeleton className="h-14 bg-card" />
                <Skeleton className="h-14 bg-card" />
                <Skeleton className="h-14 bg-card" />
              </div>
            ) : doctors.length ? (
              <ul className="mt-2 divide-y divide-border/70">
                {doctors.map((doctor) => (
                  <li key={doctor.id} className="flex flex-wrap items-center justify-between gap-3 py-3.5">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-foreground">{doctor.full_name}</p>
                      <p className="text-sm tabular-nums text-muted-foreground">
                        {doctor.specialty_name}, {doctor.consultation_minutes} min
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Button
                        variant={editingDoctor?.id === doctor.id ? "default" : "secondary"}
                        size="sm"
                        aria-pressed={editingDoctor?.id === doctor.id}
                        onClick={() => void openScheduleEditor(doctor)}
                      >
                        <CalendarClock size={14} aria-hidden="true" />
                        Hours
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="size-9"
                        aria-label={`Deactivate ${doctor.full_name}`}
                        title="Deactivate doctor"
                        onClick={() => void deactivateDoctor(doctor)}
                      >
                        <Trash2 size={16} aria-hidden="true" />
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-4 text-sm text-muted-foreground">No active doctors yet. Create the first one with the form.</p>
            )}
          </div>
        </div>

        {editingDoctor && (
          <div className="mt-5 rounded-3xl bg-[#e2ecf5] p-5 sm:p-7" aria-labelledby="hours-editor-title" role="region">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 id="hours-editor-title" ref={editorHeadingRef} tabIndex={-1} className="text-lg font-bold text-foreground outline-none">
                  Weekly hours for {editingDoctor.full_name}
                </h3>
                <p className="mt-0.5 text-sm text-muted-foreground">Clinic time, Asia/Karachi. Changes apply to new bookings.</p>
              </div>
              <Button variant="light" size="icon" className="size-10" aria-label="Close hours editor" onClick={closeEditor}>
                <X size={18} aria-hidden="true" />
              </Button>
            </div>
            <div className="mt-5">
              {editingHours ? (
                <WeeklyHoursEditor idPrefix="edit-doctor" value={editingHours} onChange={setEditingHours} disabled={savingHours} />
              ) : (
                <Skeleton className="h-80 bg-card" />
              )}
            </div>
            <div className="mt-5 flex flex-wrap gap-3">
              <Button disabled={!editingHours || savingHours} onClick={() => void saveExistingDoctorHours()}>
                <Save size={15} aria-hidden="true" />
                {savingHours ? "Saving hours…" : "Save hours"}
              </Button>
              <Button variant="light" onClick={closeEditor}>
                Cancel
              </Button>
            </div>
          </div>
        )}
      </section>

      <section id="specialties" aria-labelledby="specialties-title">
        <SectionHeading id="specialties-title" title="Specialties" description="Departments patients can filter by in the public directory." />

        <div className="grid gap-5 md:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
          <div className="h-fit rounded-3xl bg-surface p-5 sm:p-7">
            <h3 className="text-lg font-bold text-foreground">New specialty</h3>
            <form onSubmit={createSpecialty} className="mt-4 space-y-4">
              <Field label="Name">
                <Input required name="specialtyName" minLength={2} maxLength={100} placeholder="Cardiology" className="bg-card" />
              </Field>
              <Field label="Description">
                <Input name="description" maxLength={300} placeholder="Heart and cardiovascular care" className="bg-card" />
              </Field>
              <Button disabled={addingSpecialty}>
                <Plus size={16} aria-hidden="true" />
                {addingSpecialty ? "Adding…" : "Add specialty"}
              </Button>
            </form>
          </div>

          <div className="rounded-3xl bg-surface p-5 sm:p-7">
            <h3 className="text-lg font-bold text-foreground">In the directory</h3>
            {loading ? (
              <div className="mt-4 space-y-3">
                <Skeleton className="h-12 bg-card" />
                <Skeleton className="h-12 bg-card" />
              </div>
            ) : specialties.length ? (
              <ul className="mt-2 divide-y divide-border/70">
                {specialties.map((specialty) => (
                  <li key={specialty.id} className="flex items-center justify-between gap-3 py-3.5">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-foreground">{specialty.name}</p>
                      {specialty.description && <p className="text-sm text-muted-foreground">{specialty.description}</p>}
                    </div>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="size-9 shrink-0"
                      aria-label={`Delete ${specialty.name}`}
                      title="Delete specialty"
                      onClick={() => void deleteSpecialty(specialty)}
                    >
                      <Trash2 size={16} aria-hidden="true" />
                    </Button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-4 text-sm text-muted-foreground">No specialties yet. Add one to start building the directory.</p>
            )}
          </div>
        </div>
      </section>
    </WorkspaceShell>
  );
}
