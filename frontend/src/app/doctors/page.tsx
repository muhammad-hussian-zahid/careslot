"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { CalendarClock, Clock3, Search, X } from "lucide-react";
import { api, errorMessage } from "@/lib/api";
import { initials as getInitials } from "@/lib/format";
import type { Doctor, Specialty } from "@/lib/types";
import { Button, ButtonArrow } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/workspace";
import { useScrollReveals } from "@/components/use-scroll-reveals";

export default function DoctorsPage() {
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [specialties, setSpecialties] = useState<Specialty[]>([]);
  const [search, setSearch] = useState("");
  const [specialtyId, setSpecialtyId] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  const requestId = useRef(0);

  useScrollReveals([doctors.length, loading]);

  /** Loads the directory for the given filters and mirrors them in the URL so results can be shared. */
  async function loadDoctors(searchValue = search, specialtyValue = specialtyId, updateUrl = true) {
    const current = ++requestId.current;
    setLoading(true);
    setError("");
    const params = new URLSearchParams();
    if (searchValue.trim()) params.set("search", searchValue.trim());
    if (specialtyValue) params.set("specialty_id", specialtyValue);
    if (updateUrl) {
      const url = new URLSearchParams();
      if (searchValue.trim()) url.set("search", searchValue.trim());
      if (specialtyValue) url.set("specialty", specialtyValue);
      window.history.replaceState(null, "", `/doctors${url.size ? `?${url}` : ""}`);
    }
    try {
      const data = await api.doctors(params.toString());
      if (current === requestId.current) setDoctors(data);
    } catch (reason) {
      if (current === requestId.current) setError(errorMessage(reason, "Unable to load doctors."));
    } finally {
      if (current === requestId.current) setLoading(false);
    }
  }

  useEffect(() => {
    api.specialties().then(setSpecialties).catch(() => setSpecialties([]));
    const params = new URLSearchParams(window.location.search);
    const initialSearch = params.get("search") ?? "";
    const initialSpecialty = params.get("specialty") ?? "";
    setSearch(initialSearch);
    setSpecialtyId(initialSpecialty);
    void loadDoctors(initialSearch, initialSpecialty, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const hasFilters = Boolean(search.trim() || specialtyId);

  return (
    <div className="min-h-[80svh] bg-background">
      <section className="bg-background pt-4 sm:pt-8">
        <div className="mx-auto max-w-7xl rounded-3xl bg-[#e2ecf5] px-5 py-10 sm:px-10 lg:py-14">
          <div className="grid gap-4 md:grid-cols-[1fr_auto] md:items-end">
            <div>
              <h1 className="text-[clamp(2.1rem,4.4vw,3.6rem)] font-bold leading-[1.05] tracking-[-0.03em] text-foreground">
                Find a doctor
              </h1>
              <p className="mt-3 max-w-2xl text-base leading-relaxed text-foreground">
                Search by name or specialty, then book an open in-person time straight from the doctor&apos;s weekly schedule.
              </p>
            </div>
            <p className="inline-flex w-fit items-center gap-2 rounded-full bg-white px-3.5 py-2 text-sm font-semibold text-foreground">
              <CalendarClock size={15} className="text-primary" aria-hidden="true" />
              All times in Asia/Karachi
            </p>
          </div>

          <form
            onSubmit={(event) => {
              event.preventDefault();
              void loadDoctors();
            }}
            role="search"
            className="mt-8 grid gap-3 rounded-3xl bg-white p-3 sm:grid-cols-[minmax(0,1fr)_240px_auto] sm:p-4"
          >
            <label className="min-w-0">
              <span className="mb-1.5 block text-sm font-semibold text-foreground">Doctor or specialty</span>
              <span className="relative block">
                <Search
                  size={16}
                  className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground"
                  aria-hidden="true"
                />
                <Input
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  type="search"
                  name="search"
                  enterKeyHint="search"
                  placeholder="Dr. Khan, cardiology, pediatrics…"
                  className="pl-10"
                />
              </span>
            </label>

            <label>
              <span className="mb-1.5 block text-sm font-semibold text-foreground">Specialty</span>
                <Select
                  value={specialtyId}
                  onChange={(event) => {
                    const next = event.target.value;
                    setSpecialtyId(next);
                    void loadDoctors(search, next);
                  }}
                >
                  <option value="">All specialties</option>
                  {specialties.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
                </Select>
            </label>

            <Button type="submit" className="self-end">
              <Search size={16} aria-hidden="true" />
              Search
            </Button>
          </form>

          {specialties.length > 0 && (
            <div className="mt-4 flex flex-wrap items-center gap-2" role="group" aria-label="Filter by specialty">
              <button
                type="button"
                onClick={() => {
                  setSpecialtyId("");
                  void loadDoctors(search, "");
                }}
                className={`min-h-10 cursor-pointer rounded-full px-4 text-sm font-semibold transition-colors duration-200 ${
                  !specialtyId
                    ? "bg-primary text-primary-foreground"
                    : "bg-white text-foreground hover:bg-primary hover:text-primary-foreground"
                }`}
              >
                All specialties
              </button>
              {specialties.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setSpecialtyId(String(item.id));
                    void loadDoctors(search, String(item.id));
                  }}
                  className={`min-h-10 cursor-pointer rounded-full px-4 text-sm font-semibold transition-colors duration-200 ${
                    specialtyId === String(item.id)
                      ? "bg-primary text-primary-foreground"
                      : "bg-white text-foreground hover:bg-primary hover:text-primary-foreground"
                  }`}
                >
                  {item.name}
                </button>
              ))}
            </div>
          )}
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-5 py-10 sm:px-8 lg:py-12">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4" aria-live="polite">
          <div className="flex items-baseline gap-3">
            <h2 className="text-xl font-semibold text-foreground">
              {loading ? "Loading doctors…" : `${doctors.length} ${doctors.length === 1 ? "doctor" : "doctors"} taking bookings`}
            </h2>
            {hasFilters && !loading && (
              <button
                type="button"
                onClick={() => {
                  setSearch("");
                  setSpecialtyId("");
                  void loadDoctors("", "");
                }}
                className="inline-flex cursor-pointer items-center gap-1 text-sm font-semibold text-primary hover:underline"
              >
                <X size={14} aria-hidden="true" />
                Reset filters
              </button>
            )}
          </div>
          <span className="text-sm text-muted-foreground">Open a doctor to see 7 days of open times</span>
        </div>

        {error && (
          <p role="alert" className="mb-6 rounded-2xl bg-red-50 p-4 text-sm font-medium text-red-800">
            {error}
          </p>
        )}

        {loading ? (
          <div className="space-y-3" aria-busy="true" aria-label="Loading doctors">
            <Skeleton className="h-32 rounded-3xl" />
            <Skeleton className="h-32 rounded-3xl" />
            <Skeleton className="h-32 rounded-3xl" />
          </div>
        ) : doctors.length ? (
          <div className="space-y-3">
            {doctors.map((doctor, index) => (
              <article
                key={doctor.id}
                data-reveal
                style={{ "--reveal-delay": `${Math.min(index * 55, 220)}ms` } as React.CSSProperties}
                className="group/card relative grid gap-5 rounded-3xl bg-surface p-5 transition-colors duration-300 hover:bg-[#e2ecf5] md:grid-cols-[auto_minmax(0,1fr)_auto] md:items-center md:p-6"
              >
                <div
                  aria-hidden="true"
                  className="grid size-16 place-items-center rounded-2xl bg-card text-lg font-bold text-primary transition-colors duration-300 group-hover/card:bg-primary group-hover/card:text-primary-foreground"
                >
                  {getInitials(doctor.full_name)}
                </div>

                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <h3 className="text-lg font-semibold text-foreground">{doctor.full_name}</h3>
                    <span className="rounded-full bg-card px-3 py-0.5 text-sm font-semibold text-primary">
                      {doctor.specialty_name}
                    </span>
                  </div>
                  <p className="mt-1.5 max-w-2xl text-base leading-relaxed text-foreground">
                    {doctor.bio || "In-person consultations with time to talk through your symptoms and next steps."}
                  </p>
                  <p className="mt-2.5 inline-flex items-center gap-1.5 text-sm font-medium tabular-nums text-muted-foreground">
                    <Clock3 size={15} className="text-primary" aria-hidden="true" />
                    {doctor.consultation_minutes}-minute in-person visit
                  </p>
                </div>

                <Button asChild className="md:justify-self-end">
                  <Link href={`/doctors/${doctor.id}`} aria-label={`See open times for ${doctor.full_name}`}>
                    See open times
                    <ButtonArrow />
                  </Link>
                </Button>
              </article>
            ))}
          </div>
        ) : (
          !error && (
            <div className="rounded-3xl bg-surface px-6 py-16 text-center">
              <h3 className="text-lg font-semibold text-foreground">No doctors match this search</h3>
              <p className="mx-auto mt-1.5 max-w-md text-sm text-muted-foreground">
                Try another name, or clear the specialty filter to see everyone taking bookings.
              </p>
              <Button
                variant="secondary"
                className="mt-5"
                onClick={() => {
                  setSearch("");
                  setSpecialtyId("");
                  void loadDoctors("", "");
                }}
              >
                Show all doctors
              </Button>
            </div>
          )
        )}
      </section>
    </div>
  );
}