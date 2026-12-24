"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  ChevronDown,
  Search,
  Users,
} from "lucide-react";
import { api } from "@/lib/api";
import type { DaySlots, Doctor, Specialty } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { useScrollReveals } from "@/components/use-scroll-reveals";

const accordionItems = [
  {
    title: "Real-time weekly clinic schedules",
    body: "Every slot you see comes directly from each clinician's recurring clinic hours in Asia/Karachi, minus scheduled time off and existing bookings.",
  },
  {
    title: "Atomic double-booking prevention",
    body: "Reserving a time locks that slot immediately in PostgreSQL so two patients can never accidentally book the same doctor or overlap visits.",
  },
  {
    title: "Flexible 2-hour reschedule guarantee",
    body: "Plans change. Cancel or swap to a different slot online anytime more than two hours before your scheduled clinic visit.",
  },
];

const metrics = [
  { value: "5+", label: "Medical specialties", detail: "Primary care, cardiology, pediatrics, dermatology, and orthopedics." },
  { value: "30m", label: "Focused consultations", detail: "Clear appointment durations set per clinician before you book." },
  { value: "2h", label: "Flexible change window", detail: "Reschedule or cancel online up to two hours before arrival." },
  { value: "100%", label: "Conflict-free slots", detail: "Database-backed slot reservations prevent double-bookings." },
];

const roleCards = [
  {
    id: "patients",
    label: "For Patients",
    title: "Search & book in seconds",
    copy: "Filter by specialty, check 7 days of openings, and reschedule online.",
    src: "/images/clinic-exam-care.jpg",
    alt: "Clinician speaking gently with a young patient in a modern examination room",
    href: "/doctors",
  },
  {
    id: "doctors",
    label: "For Doctors",
    title: "Control hours & time off",
    copy: "Set recurring weekday hours, block leave dates, and confirm visits.",
    src: "/images/clinic-consult-desk.jpg",
    alt: "Physician seated at a modern clinic consultation desk",
    href: "/login",
  },
  {
    id: "admins",
    label: "For Coordinators",
    title: "Manage the clinic directory",
    copy: "Onboard clinicians, organize specialties, and adjust schedules.",
    src: "/images/clinic-notes-desk.jpg",
    alt: "Doctor preparing visit notes at a clinic desk",
    href: "/login",
  },
  {
    id: "slots",
    label: "Live Calendar",
    title: "Synchronized PKT timeline",
    copy: "Every visit transition writes to a clear, auditable event trail.",
    src: "/images/clinic-checkup.jpg",
    alt: "Physician conducting an attentive in-person checkup",
    href: "/doctors",
  },
];

const clinicGuides = [
  {
    tag: "Booking status",
    title: "Pending vs confirmed visits",
    copy: "New bookings start pending while reserving the time, then confirm once reviewed.",
    src: "/images/clinic-exam-care.jpg",
  },
  {
    tag: "Rescheduling",
    title: "Moving times up to 2 hours ahead",
    copy: "Rescheduling releases your old slot and locks your new time atomically.",
    src: "/images/clinic-notes-desk.jpg",
  },
  {
    tag: "Clinic hours",
    title: "Asia/Karachi time consistency",
    copy: "All weekly clinician hours and reminders stay anchored to local clinic time.",
    src: "/images/clinic-checkup.jpg",
  },
];

function PillArrow() {
  return (
    <span className="grid size-6 place-items-center rounded-full bg-white text-primary transition-transform duration-200 group-hover:translate-x-0.5">
      <ArrowUpRight size={13} aria-hidden="true" />
    </span>
  );
}

export function HomeExperience() {
  const [specialties, setSpecialties] = useState<Specialty[]>([]);
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [query, setQuery] = useState("");
  const [openAccordion, setOpenAccordion] = useState(0);
  const [specialtyIdx, setSpecialtyIdx] = useState(0);
  const [selectedDoctorId, setSelectedDoctorId] = useState<number | null>(null);
  const [liveRange, setLiveRange] = useState<DaySlots[]>([]);
  const [loadingRange, setLoadingRange] = useState(false);
  const [activeRole, setActiveRole] = useState(0);
  const [loadError, setLoadError] = useState(false);

  useScrollReveals([specialties.length, doctors.length]);

  useEffect(() => {
    let active = true;
    Promise.all([api.specialties(), api.doctors("page=1&page_size=6")])
      .then(([specialtyData, doctorData]) => {
        if (!active) return;
        setSpecialties(specialtyData);
        setDoctors(doctorData);
        if (doctorData.length > 0) setSelectedDoctorId(doctorData[0].id);
      })
      .catch(() => {
        if (active) setLoadError(true);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!selectedDoctorId) return;
    let active = true;
    setLoadingRange(true);
    api
      .availabilityRange(String(selectedDoctorId), 5)
      .then((days) => {
        if (active) setLiveRange(days);
      })
      .catch(() => {
        if (active) setLiveRange([]);
      })
      .finally(() => {
        if (active) setLoadingRange(false);
      });
    return () => {
      active = false;
    };
  }, [selectedDoctorId]);

  const activeSpecialty = specialties[specialtyIdx] ?? null;
  const activeDoctor = useMemo(
    () => doctors.find((d) => d.id === selectedDoctorId) ?? doctors[0] ?? null,
    [doctors, selectedDoctorId],
  );
  const firstOpenDay = useMemo(
    () => liveRange.find((day) => day.slots.length > 0) ?? liveRange[0] ?? null,
    [liveRange],
  );

  function goSearch(e: React.FormEvent) {
    e.preventDefault();
    const params = new URLSearchParams();
    if (query.trim()) params.set("search", query.trim());
    window.location.assign(`/doctors${params.size ? `?${params}` : ""}`);
  }

  return (
    <div className="overflow-x-clip bg-background text-foreground">
      {/* 1. HELTRO SOFT ICE-BLUE CLINICAL HERO */}
      <section className="pb-16 pt-4 sm:pt-8 lg:pb-24">
        <div className="mx-auto max-w-7xl px-5 sm:px-8">
          <div className="grid items-stretch gap-8 rounded-3xl bg-[#e2ecf5] p-5 sm:p-10 lg:grid-cols-12 lg:gap-10 lg:p-12">
            {/* Hero Left */}
            <div className="flex min-w-0 flex-col justify-between lg:col-span-6">
              <div>
                <h1 className="text-[clamp(2.4rem,4.8vw,4.45rem)] font-bold leading-[1.02] tracking-[-0.035em] text-foreground">
                  <span className="hero-line-mask">
                    <span className="hero-line-inner" style={{ "--line-i": 0 } as React.CSSProperties}>
                      Smarter care,
                    </span>
                  </span>
                  <span className="hero-line-mask">
                    <span className="hero-line-inner" style={{ "--line-i": 1 } as React.CSSProperties}>
                      zero wait
                    </span>
                  </span>
                </h1>

                <p
                  data-load
                  style={{ "--load-delay": "220ms" } as React.CSSProperties}
                  className="mt-5 max-w-[52ch] text-base leading-relaxed text-foreground"
                >
                  Find verified specialists, preview live clinic hours in Asia/Karachi, and book or reschedule your in-person visit in seconds.
                </p>

                <div
                  data-load
                  style={{ "--load-delay": "300ms" } as React.CSSProperties}
                  className="mt-7 flex flex-wrap items-center gap-3"
                >
                  <Button asChild className="h-12 px-6 text-base">
                    <Link href="/doctors">
                      <span>Book a visit</span>
                      <PillArrow />
                    </Link>
                  </Button>
                  <Button variant="outline" asChild className="h-12 bg-white px-6 text-base">
                    <Link href="/register">Create account</Link>
                  </Button>
                </div>

                <form
                  data-load
                  style={{ "--load-delay": "360ms" } as React.CSSProperties}
                  onSubmit={goSearch}
                  className="mt-6 flex items-center gap-2 rounded-full bg-white p-1.5 pl-4"
                >
                  <Search size={16} className="shrink-0 text-muted-foreground" aria-hidden="true" />
                  <input
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Search clinician or specialty…"
                    aria-label="Search clinician or specialty"
                    className="h-10 min-w-0 flex-1 bg-transparent text-base text-foreground placeholder:text-muted-foreground focus:outline-none"
                  />
                  <Button type="submit" size="sm" className="h-10 px-5 text-sm">
                    Find
                  </Button>
                </form>
              </div>

              {/* Heltro 2x2 white clinical specialty chips */}
              <div
                data-load
                style={{ "--load-delay": "420ms" } as React.CSSProperties}
                className="mt-8 grid grid-cols-2 gap-2.5 sm:max-w-md"
              >
                {(specialties.length
                  ? specialties.slice(0, 4)
                  : [
                      { id: 1, name: "Cardiology", description: "" },
                      { id: 2, name: "Family Medicine", description: "" },
                      { id: 3, name: "Pediatrics", description: "" },
                      { id: 4, name: "Dermatology", description: "" },
                    ]
                ).map((item) => (
                  <Link
                    key={item.id}
                    href={`/doctors?specialty=${item.id}`}
                    className="group flex min-w-0 items-center justify-between rounded-full bg-white px-4 py-2.5 text-sm font-semibold text-foreground transition-colors hover:bg-primary hover:text-white"
                  >
                    <span className="truncate">{item.name}</span>
                    <ArrowRight
                      size={14}
                      className="shrink-0 text-accent transition-transform group-hover:translate-x-0.5 group-hover:text-white"
                      aria-hidden="true"
                    />
                  </Link>
                ))}
              </div>
            </div>

            {/* Hero Right — Heltro portrait + crisp white floating clinical cards */}
            <div className="relative min-w-0 lg:col-span-6">
              <div
                data-shutter
                className="relative aspect-[4/4.3] w-full overflow-hidden rounded-2xl bg-white lg:aspect-auto lg:min-h-[650px]"
              >
                <Image
                  src="/images/clinic-consult-desk.jpg"
                  alt="Doctor ready in a calm modern clinic consultation office"
                  fill
                  priority
                  sizes="(min-width: 1024px) 45vw, 100vw"
                  className="object-cover"
                />

                {/* Top floating clinician trust pill */}
                <div className="absolute left-4 right-4 top-4 flex items-center justify-between gap-2">
                  <div className="inline-flex items-center gap-2.5 rounded-full bg-white/95 px-4 py-2 text-sm font-medium text-foreground">
                    <span className="flex -space-x-1.5" aria-hidden="true">
                      <span className="grid size-6 place-items-center rounded-full border border-white bg-primary text-[13px] font-bold text-white">
                        A
                      </span>
                      <span className="grid size-6 place-items-center rounded-full border border-white bg-accent text-[13px] font-bold text-white">
                        H
                      </span>
                    </span>
                    <span>
                      <strong className="text-primary">{doctors.length || "Active"}</strong> verified clinicians
                    </span>
                  </div>

                  <Link
                    href="/doctors"
                    aria-label="Open booking directory"
                    className="grid size-11 shrink-0 place-items-center rounded-full bg-primary text-white transition-transform duration-200 hover:scale-105"
                  >
                    <ArrowUpRight size={18} aria-hidden="true" />
                  </Link>
                </div>

                {/* Bottom Heltro twin floating white stat cards */}
                <div className="absolute inset-x-4 bottom-4 grid grid-cols-2 gap-3">
                  <div className="rounded-2xl bg-white/95 p-4">
                    <p className="text-2xl font-bold tabular-nums text-primary">
                      {specialties.length || 5}+
                    </p>
                    <p className="mt-0.5 text-sm text-foreground">Open specialties</p>
                  </div>
                  <div className="rounded-2xl bg-white/95 p-4">
                    <p className="text-2xl font-bold tabular-nums text-foreground">2 hrs</p>
                    <p className="mt-0.5 text-sm text-foreground">Change window</p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 2. HELTRO SPLIT ABOUT + INTERACTIVE CARE ACCORDION */}
      <section className="py-16 lg:py-24">
        <div className="mx-auto grid max-w-7xl items-center gap-10 px-5 sm:px-8 lg:grid-cols-12 lg:gap-14">
          <div className="relative min-w-0 lg:col-span-5" data-reveal>
            <div className="relative aspect-[4/4.2] overflow-hidden rounded-2xl bg-surface">
              <Image
                src="/images/clinic-exam-care.jpg"
                alt="Clinician consulting warmly with a patient in an examination suite"
                fill
                sizes="(min-width: 1024px) 40vw, 100vw"
                className="object-cover"
              />
            </div>
          </div>

          <div className="min-w-0 lg:col-span-7" data-reveal style={{ "--reveal-delay": "90ms" } as React.CSSProperties}>
            <h2 className="text-[26px] font-bold leading-tight tracking-tight text-foreground sm:text-4xl">
              Clear, punctual clinic schedules
            </h2>
            <p className="mt-4 max-w-[56ch] text-base leading-relaxed text-foreground">
              CareSlot replaces back-and-forth clinic phone calls with live weekly hours, clear visit lengths, and instant status updates.
            </p>
            <div className="mt-6">
              <Button asChild className="h-12 px-6 text-base">
                <Link href="/doctors">
                  <span>Explore clinicians</span>
                  <PillArrow />
                </Link>
              </Button>
            </div>

            <div className="mt-8 space-y-2.5">
              {accordionItems.map((item, idx) => {
                const isOpen = openAccordion === idx;
                return (
                  <div key={item.title} className="rounded-2xl bg-surface px-5 py-4">
                    <button
                      type="button"
                      onClick={() => setOpenAccordion(isOpen ? -1 : idx)}
                      aria-expanded={isOpen}
                      className="flex w-full cursor-pointer items-center justify-between gap-4 text-left text-base font-semibold text-foreground"
                    >
                      <span>{item.title}</span>
                      <ChevronDown
                        size={18}
                        aria-hidden="true"
                        className={`shrink-0 text-primary transition-transform duration-200 ${
                          isOpen ? "rotate-180" : ""
                        }`}
                      />
                    </button>
                    {isOpen && (
                      <p className="mt-2.5 max-w-[58ch] text-base leading-relaxed text-foreground">{item.body}</p>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* 3. HELTRO COMPREHENSIVE MEDICAL SPECIALTIES SHOWCASE */}
      <section id="specialties" className="py-16 lg:py-24">
        <div className="mx-auto max-w-7xl px-5 sm:px-8">
          <div className="mx-auto max-w-2xl text-center" data-reveal>
            <h2 className="text-[26px] font-bold leading-tight tracking-tight text-foreground sm:text-4xl">
              Medical specialties ready to book
            </h2>
            <p className="mt-3 text-base text-foreground">
              Browse active departments and view clinicians open for in-person appointments.
            </p>
          </div>

          <div
            data-reveal
            style={{ "--reveal-delay": "80ms" } as React.CSSProperties}
            className="mt-10 overflow-hidden rounded-3xl bg-surface p-5 sm:p-8"
          >
            <div className="grid items-center gap-8 lg:grid-cols-12">
              <div className="relative aspect-[16/10] overflow-hidden rounded-2xl bg-card lg:col-span-6">
                <Image
                  src="/images/clinic-notes-desk.jpg"
                  alt="Clinician reviewing patient notes in clinic department"
                  fill
                  sizes="(min-width: 1024px) 45vw, 100vw"
                  className="object-cover"
                />
              </div>

              <div className="min-w-0 lg:col-span-6">
                <h3 className="text-2xl font-bold leading-tight text-foreground sm:text-3xl">
                  {activeSpecialty ? activeSpecialty.name : loadError ? "Clinic Specialties" : "Loading specialty…"}
                </h3>
                <p className="mt-3 max-w-[52ch] text-base leading-relaxed text-foreground">
                  {activeSpecialty?.description ||
                    "Personalized in-person consultations scheduled directly against verified doctor hours."}
                </p>

                <div className="mt-6 flex flex-wrap items-center gap-3">
                  <Button asChild className="h-11 px-5 text-base">
                    <Link href={activeSpecialty ? `/doctors?specialty=${activeSpecialty.id}` : "/doctors"}>
                      <span>View {activeSpecialty?.name ?? "doctors"}</span>
                      <PillArrow />
                    </Link>
                  </Button>
                  {specialties.length > 1 && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        aria-label="Previous specialty"
                        onClick={() =>
                          setSpecialtyIdx((prev) => (prev - 1 + specialties.length) % specialties.length)
                        }
                        className="grid size-10 cursor-pointer place-items-center rounded-full bg-white text-foreground transition-colors hover:bg-primary hover:text-white"
                      >
                        <ArrowLeft size={16} aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        aria-label="Next specialty"
                        onClick={() => setSpecialtyIdx((prev) => (prev + 1) % specialties.length)}
                        className="grid size-10 cursor-pointer place-items-center rounded-full bg-white text-foreground transition-colors hover:bg-primary hover:text-white"
                      >
                        <ArrowRight size={16} aria-hidden="true" />
                      </button>
                    </div>
                  )}
                </div>

                {specialties.length > 0 && (
                  <div className="mt-6 flex flex-wrap gap-2">
                    {specialties.map((item, idx) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setSpecialtyIdx(idx)}
                        className={`cursor-pointer rounded-full px-4 py-1.5 text-sm font-semibold transition-colors ${
                          specialtyIdx === idx
                            ? "bg-primary text-white"
                            : "bg-white text-foreground hover:bg-[#e2ecf5]"
                        }`}
                      >
                        {item.name}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 4. HELTRO 4-COLUMN METRICS + WIDE LIVE SCHEDULE SPOTLIGHT */}
      <section className="py-16 lg:py-24">
        <div className="mx-auto max-w-7xl px-5 sm:px-8">
          <div className="max-w-2xl" data-reveal>
            <h2 className="text-[26px] font-bold leading-tight tracking-tight text-foreground sm:text-4xl">
              Built to cut clinic wait times
            </h2>
          </div>

          <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {metrics.map((m, idx) => (
              <article
                key={m.label}
                data-reveal
                style={{ "--reveal-delay": `${idx * 65}ms` } as React.CSSProperties}
                className="rounded-2xl bg-surface p-6 transition-colors hover:bg-[#e8f0f7]"
              >
                <p className="text-4xl font-bold tabular-nums tracking-tight text-primary">
                  {m.value}
                </p>
                <p className="mt-3 text-base font-bold text-foreground">{m.label}</p>
                <p className="mt-1.5 text-base leading-relaxed text-foreground">{m.detail}</p>
              </article>
            ))}
          </div>

          {/* Wide Heltro spotlight card — LIVE interactive slot explorer */}
          <div
            data-reveal
            className="mt-10 overflow-hidden rounded-3xl bg-[#e2ecf5] p-6 sm:p-10"
          >
            <div className="mx-auto max-w-2xl text-center">
              <h3 className="text-2xl font-bold leading-tight tracking-tight text-foreground sm:text-3xl">
                Preview live openings right now
              </h3>
              <p className="mt-2 text-base text-foreground">
                Select a clinician to check real available times before creating an account.
              </p>
            </div>

            {doctors.length > 0 ? (
              <div className="mt-6 flex flex-wrap justify-center gap-2">
                {doctors.slice(0, 4).map((doc) => {
                  const selected = activeDoctor?.id === doc.id;
                  return (
                    <button
                      key={doc.id}
                      type="button"
                      onClick={() => setSelectedDoctorId(doc.id)}
                      className={`cursor-pointer rounded-full px-4 py-2 text-sm font-semibold transition-colors ${
                        selected
                          ? "bg-primary text-white"
                          : "bg-white text-foreground hover:bg-white/80"
                      }`}
                    >
                      {doc.full_name} · {doc.specialty_name}
                    </button>
                  );
                })}
              </div>
            ) : null}

            <div className="mt-6 rounded-2xl bg-white p-5 sm:p-6">
              {activeDoctor ? (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-3 pb-4">
                    <div>
                      <p className="text-sm font-semibold text-accent">{activeDoctor.specialty_name}</p>
                      <p className="text-xl font-bold text-foreground">{activeDoctor.full_name}</p>
                    </div>
                    <span className="rounded-full bg-surface px-3.5 py-1.5 text-sm font-semibold tabular-nums text-foreground">
                      {activeDoctor.consultation_minutes} min visit · PKT
                    </span>
                  </div>

                  {loadingRange ? (
                    <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                      <span className="h-11 rounded-full bg-surface" />
                      <span className="h-11 rounded-full bg-surface" />
                      <span className="h-11 rounded-full bg-surface" />
                      <span className="h-11 rounded-full bg-surface" />
                    </div>
                  ) : firstOpenDay && firstOpenDay.slots.length > 0 ? (
                    <div className="mt-2">
                      <p className="text-sm font-semibold text-muted-foreground">
                        Next open day:{" "}
                        <span className="text-foreground">
                          {new Intl.DateTimeFormat("en", {
                            weekday: "long",
                            month: "short",
                            day: "numeric",
                            timeZone: "Asia/Karachi",
                          }).format(new Date(`${firstOpenDay.day}T12:00:00+05:00`))}
                        </span>
                      </p>
                      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                        {firstOpenDay.slots.slice(0, 8).map((slot) => (
                          <Link
                            key={slot.starts_at}
                            href={`/doctors/${activeDoctor.id}`}
                            className="flex min-h-11 items-center justify-center rounded-full bg-surface px-3 text-sm font-semibold tabular-nums text-foreground transition-colors hover:bg-primary hover:text-white"
                          >
                            {new Intl.DateTimeFormat("en", {
                              hour: "numeric",
                              minute: "2-digit",
                              timeZone: "Asia/Karachi",
                            }).format(new Date(slot.starts_at))}
                          </Link>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <p className="mt-4 text-base text-foreground">
                      No slots open in the next 5 days. View the clinician profile for later dates.
                    </p>
                  )}
                </>
              ) : (
                <p className="py-6 text-center text-base text-foreground">
                  {loadError ? "Unable to load live clinic slots." : "Loading live schedules…"}
                </p>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* 5. HELTRO 2-COLUMN CLINICIAN & CONSULTATION DIRECTORY LIST */}
      <section className="py-16 lg:py-24">
        <div className="mx-auto max-w-7xl px-5 sm:px-8">
          <div className="mx-auto max-w-2xl text-center" data-reveal>
            <h2 className="text-[26px] font-bold leading-tight tracking-tight text-foreground sm:text-4xl">
              Clear clinician consultations
            </h2>
            <p className="mt-3 text-base text-foreground">
              Know the exact consultation duration and specialty before choosing your slot.
            </p>
          </div>

          <div className="mt-10 grid gap-4 md:grid-cols-2">
            {doctors.map((doctor, idx) => (
              <Link
                key={doctor.id}
                href={`/doctors/${doctor.id}`}
                data-reveal
                style={{ "--reveal-delay": `${Math.min(idx * 55, 220)}ms` } as React.CSSProperties}
                className="group flex min-w-0 items-center justify-between gap-4 overflow-hidden rounded-2xl bg-surface p-4 transition-colors hover:bg-[#e5eef6]"
              >
                <div className="flex min-w-0 items-center gap-4">
                  <div className="grid size-14 shrink-0 place-items-center rounded-xl bg-white text-sm font-bold text-primary">
                    {doctor.full_name
                      .replace(/^Dr\.?\s+/i, "")
                      .split(/\s+/)
                      .slice(0, 2)
                      .map((s) => s[0])
                      .join("")}
                  </div>
                  <div className="min-w-0">
                    <h3 className="truncate text-base font-semibold text-foreground group-hover:text-primary">
                      {doctor.full_name}
                    </h3>
                    <p className="mt-0.5 truncate text-sm text-muted-foreground">
                      {doctor.specialty_name} · {doctor.bio || "In-person clinic consultation"}
                    </p>
                  </div>
                </div>
                <span className="shrink-0 rounded-full bg-white px-3.5 py-1.5 text-sm font-bold tabular-nums text-primary">
                  {doctor.consultation_minutes} min
                </span>
              </Link>
            ))}
          </div>

          <div className="mt-8 text-center">
            <Button asChild className="h-12 px-6 text-base">
              <Link href="/doctors">
                <span>View full directory</span>
                <PillArrow />
              </Link>
            </Button>
          </div>
        </div>
      </section>

      {/* 6. HELTRO SPLIT PHOTO + STACKED DEEP-NAVY & ICE-BLUE FEATURE CARDS */}
      <section className="py-16 lg:py-24">
        <div className="mx-auto max-w-7xl px-5 sm:px-8">
          <div className="grid gap-6 lg:grid-cols-12">
            <div
              data-reveal
              className="relative aspect-[16/11] overflow-hidden rounded-3xl bg-surface lg:col-span-7 lg:aspect-auto lg:min-h-[420px]"
            >
              <Image
                src="/images/clinic-checkup.jpg"
                alt="Physician examining a child gently with a stethoscope"
                fill
                sizes="(min-width: 1024px) 55vw, 100vw"
                className="object-cover"
              />
            </div>

            <div
              data-reveal
              style={{ "--reveal-delay": "90ms" } as React.CSSProperties}
              className="flex flex-col gap-5 lg:col-span-5"
            >
              <div className="flex-1 rounded-3xl bg-primary p-7 text-white">
                <p className="text-sm font-semibold text-[#9ee7ef]">Clinic-grade reliability</p>
                <h3 className="mt-3 text-2xl font-bold leading-snug">
                  Synchronized clinician schedules
                </h3>
                <p className="mt-3 text-base leading-relaxed text-[#e2eef5]">
                  Time-off blocks, weekly shifts, and active reservations are enforced directly at the database layer.
                </p>
              </div>

              <div className="rounded-3xl bg-[#e2ecf5] p-7">
                <p className="text-3xl font-bold tabular-nums text-primary">24/7</p>
                <p className="mt-2 text-base font-semibold text-foreground">
                  Online patient booking, status tracking, and 2-hour reschedules
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 7. HELTRO HUGE CONTINUOUS ANIMATED MARQUEE */}
      <section className="marquee-wrapper overflow-hidden bg-surface py-8" aria-label="CareSlot highlights">
        <div className="marquee-track items-center gap-10">
          {[0, 1].map((dup) => (
            <div key={dup} className="flex items-center gap-10 pr-10 text-[clamp(2.5rem,5.2vw,4.5rem)] font-bold tracking-tight">
              {["CareSlot", "Precision Scheduling", "Zero Wait", "Compassion"].map((word, idx) => (
                <div key={word} className="flex items-center gap-10">
                  <span className={idx % 2 === 0 ? "text-primary" : "text-foreground"}>{word}</span>
                  <svg
                    width="34"
                    height="34"
                    viewBox="0 0 32 32"
                    fill="none"
                    aria-hidden="true"
                    className="shrink-0 text-accent"
                  >
                    <path
                      d="M16 3v26M3 16h26M6.8 6.8l18.4 18.4M25.2 6.8L6.8 25.2"
                      stroke="currentColor"
                      strokeWidth="3.2"
                      strokeLinecap="round"
                    />
                  </svg>
                </div>
              ))}
            </div>
          ))}
        </div>
      </section>

      {/* 8. HELTRO 4-CARD WORKFLOW GALLERY */}
      <section id="workflow" className="py-16 lg:py-24">
        <div className="mx-auto max-w-7xl px-5 sm:px-8">
          <div className="mx-auto max-w-2xl text-center" data-reveal>
            <h2 className="text-[26px] font-bold leading-tight tracking-tight text-foreground sm:text-4xl">
              Built for every clinic workflow
            </h2>
            <div className="mt-6 flex flex-wrap justify-center gap-2" role="tablist" aria-label="Clinic roles">
              {roleCards.map((card, idx) => (
                <button
                  key={card.id}
                  type="button"
                  role="tab"
                  aria-selected={activeRole === idx}
                  onClick={() => setActiveRole(idx)}
                  className={`cursor-pointer rounded-full px-4 py-2 text-sm font-semibold transition-colors ${
                    activeRole === idx
                      ? "bg-primary text-white"
                      : "bg-surface text-foreground hover:bg-[#e2ecf5]"
                  }`}
                >
                  {card.label}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {roleCards.map((card, idx) => {
              const selected = activeRole === idx;
              return (
                <article
                  key={card.id}
                  onClick={() => setActiveRole(idx)}
                  className={`group relative cursor-pointer overflow-hidden rounded-2xl border-2 transition-colors duration-300 ${
                    selected ? "border-primary" : "border-transparent bg-surface"
                  }`}
                >
                  <div className="relative aspect-[3/4]">
                    <Image
                      src={card.src}
                      alt={card.alt}
                      fill
                      sizes="(min-width: 1024px) 24vw, 50vw"
                      className="object-cover transition-transform duration-500 ease-expo group-hover:scale-105"
                    />
                    <div className="absolute inset-x-3 bottom-3 rounded-2xl bg-white/95 p-4">
                      <span className="text-sm font-semibold text-accent">{card.label}</span>
                      <h3 className="mt-1 text-lg font-bold leading-snug text-foreground">{card.title}</h3>
                      <p className="mt-1.5 text-sm leading-relaxed text-foreground">{card.copy}</p>
                      <Link
                        href={card.href}
                        className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-primary hover:underline"
                      >
                        Open workspace
                        <ArrowRight size={13} aria-hidden="true" />
                      </Link>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      </section>

      {/* 9. HELTRO CTA HUB WITH CLINIC MEDALLIONS */}
      <section className="py-16 lg:py-24">
        <div className="mx-auto max-w-5xl px-5 sm:px-8">
          <div
            data-reveal
            className="relative overflow-hidden rounded-3xl bg-[#e2ecf5] px-6 py-14 text-center sm:px-12 sm:py-20"
          >
            <div className="mx-auto flex max-w-2xl flex-col items-center">
              <div className="mb-6 flex items-center -space-x-3">
                <div className="relative size-14 overflow-hidden rounded-full border-2 border-white">
                  <Image src="/images/clinic-consult-desk.jpg" alt="Clinician" fill sizes="56px" className="object-cover" />
                </div>
                <div className="relative size-16 overflow-hidden rounded-full border-2 border-primary">
                  <Image src="/images/clinic-exam-care.jpg" alt="Consultation" fill sizes="64px" className="object-cover" />
                </div>
                <div className="relative size-14 overflow-hidden rounded-full border-2 border-white">
                  <Image src="/images/clinic-checkup.jpg" alt="Checkup" fill sizes="56px" className="object-cover" />
                </div>
              </div>

              <h2 className="text-[26px] font-bold leading-tight tracking-tight text-foreground sm:text-5xl">
                Ready for on-time clinic care?
              </h2>
              <p className="mt-4 max-w-[46ch] text-base text-foreground">
                Pick a doctor, choose an open hour in Asia/Karachi, and keep every update in one workspace.
              </p>
              <div className="mt-8 flex flex-wrap justify-center gap-3">
                <Button asChild className="h-12 px-6 text-base">
                  <Link href="/doctors">
                    <span>Find a doctor</span>
                    <PillArrow />
                  </Link>
                </Button>
                <Button variant="outline" asChild className="h-12 bg-white px-6 text-base">
                  <Link href="/register">
                    <Users size={16} aria-hidden="true" />
                    <span>Create account</span>
                  </Link>
                </Button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 10. HELTRO 3-CARD FAQ & CLINIC GUIDES */}
      <section id="faq" className="pb-20 pt-8 lg:pb-28">
        <div className="mx-auto max-w-7xl px-5 sm:px-8">
          <div className="mb-10 flex flex-col justify-between gap-4 sm:flex-row sm:items-end" data-reveal>
            <div>
              <h2 className="text-[26px] font-bold leading-tight tracking-tight text-foreground sm:text-4xl">
                Helpful answers before you visit
              </h2>
              <p className="mt-2 text-base text-foreground">
                Clear clinic policies so there are no surprises at check-in.
              </p>
            </div>
            <Button variant="secondary" asChild>
              <Link href="/doctors">Browse all doctors</Link>
            </Button>
          </div>

          <div className="grid gap-5 md:grid-cols-3">
            {clinicGuides.map((guide, idx) => (
              <article
                key={guide.title}
                data-reveal
                style={{ "--reveal-delay": `${idx * 70}ms` } as React.CSSProperties}
                className="overflow-hidden rounded-2xl bg-surface transition-colors hover:bg-[#e8f0f7]"
              >
                <div className="relative aspect-[16/10] w-full overflow-hidden">
                  <Image
                    src={guide.src}
                    alt={guide.title}
                    fill
                    sizes="(min-width: 768px) 32vw, 100vw"
                    className="object-cover"
                  />
                </div>
                <div className="p-6">
                  <span className="inline-block rounded-full bg-white px-3.5 py-1 text-sm font-semibold text-primary">
                    {guide.tag}
                  </span>
                  <h3 className="mt-3 text-lg font-bold leading-snug text-foreground">{guide.title}</h3>
                  <p className="mt-2 text-base leading-relaxed text-foreground">{guide.copy}</p>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
