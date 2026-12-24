"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowRight, CalendarClock, Clock3, Search, SlidersHorizontal, X } from "lucide-react";
import { api } from "@/lib/api";
import type { Doctor, Specialty } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useScrollReveals } from "@/components/use-scroll-reveals";

function getInitials(name: string): string {
  const parts = name.replace(/^Dr\.?\s+/i, "").trim().split(/\s+/);
  return parts
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("") || "DR";
}

export default function DoctorsPage() {
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [specialties, setSpecialties] = useState<Specialty[]>([]);
  const [search, setSearch] = useState("");
  const [specialtyId, setSpecialtyId] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useScrollReveals([doctors.length, loading]);

  async function loadDoctors(searchValue = search, specialtyValue = specialtyId) {
    setLoading(true);
    setError("");
    const params = new URLSearchParams();
    if (searchValue.trim()) params.set("search", searchValue.trim());
    if (specialtyValue) params.set("specialty_id", specialtyValue);
    try {
      setDoctors(await api.doctors(params.toString()));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to load doctors.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    api.specialties().then(setSpecialties).catch(() => setSpecialties([]));
    const params = new URLSearchParams(window.location.search);
    const initialSearch = params.get("search") ?? "";
    const initialSpecialty = params.get("specialty") ?? "";
    setSearch(initialSearch);
    setSpecialtyId(initialSpecialty);
    const query = new URLSearchParams();
    if (initialSearch) query.set("search", initialSearch);
    if (initialSpecialty) query.set("specialty_id", initialSpecialty);
    api
      .doctors(query.toString())
      .then(setDoctors)
      .catch((reason) => setError(reason instanceof Error ? reason.message : "Unable to load doctors."))
      .finally(() => setLoading(false));
  }, []);

  const hasFilters = Boolean(search.trim() || specialtyId);

  return (
    <div className="min-h-[80svh] bg-background">
      <section className="border-b border-border bg-surface">
        <div className="mx-auto max-w-7xl px-5 py-10 sm:px-8 lg:py-14">
          <div className="grid gap-4 md:grid-cols-[1fr_auto] md:items-end">
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
                Find your clinician
              </h1>
              <p className="mt-2 max-w-2xl text-base leading-relaxed text-muted-foreground">
                Search by doctor name or medical specialty, then pick an open in-person consultation slot directly from their live schedule.
              </p>
            </div>
            <p className="inline-flex items-center gap-2 rounded-full border border-border bg-card px-3.5 py-2 text-xs font-semibold text-muted-foreground">
              <CalendarClock size={15} className="text-primary" aria-hidden="true" />
              All times in Asia/Karachi
            </p>
          </div>

          <form
            onSubmit={(event) => {
              event.preventDefault();
              void loadDoctors();
            }}
            className="mt-8 grid gap-3 rounded-2xl border border-border bg-card p-3 sm:grid-cols-[1fr_250px_auto] sm:p-4"
          >
            <label className="min-w-0">
              <span className="mb-1.5 block text-xs font-semibold text-muted-foreground">
                Doctor or specialty
              </span>
              <span className="relative block">
                <Search
                  size={16}
                  className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground"
                  aria-hidden="true"
                />
                <Input
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Search Dr. Khan, cardiology, pediatrics…"
                  className="pl-10"
                />
              </span>
            </label>

            <label>
              <span className="mb-1.5 block text-xs font-semibold text-muted-foreground">
                Specialty
              </span>
              <span className="relative block">
                <SlidersHorizontal
                  size={15}
                  className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground"
                  aria-hidden="true"
                />
                <select
                  value={specialtyId}
                  onChange={(event) => {
                    const next = event.target.value;
                    setSpecialtyId(next);
                    void loadDoctors(search, next);
                  }}
                  className="h-11 w-full rounded-xl border border-border bg-surface pl-9 pr-3 text-sm text-foreground focus-visible:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/25"
                >
                  <option value="">All specialties</option>
                  {specialties.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
                </select>
              </span>
            </label>

            <Button type="submit" className="self-end">
              <Search size={16} aria-hidden="true" />
              Search directory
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
                className={`cursor-pointer rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                  !specialtyId
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-card text-muted-foreground hover:border-primary/50 hover:text-foreground"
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
                  className={`cursor-pointer rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                    specialtyId === String(item.id)
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-card text-muted-foreground hover:border-primary/50 hover:text-foreground"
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
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4 border-b border-border pb-4">
          <div className="flex items-baseline gap-3">
            <h2 className="text-xl font-semibold text-foreground">
              {loading ? "Loading clinicians…" : `${doctors.length} ${doctors.length === 1 ? "clinician" : "clinicians"} available`}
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
          <span className="text-sm text-muted-foreground">Select a clinician to browse their 7-day open slots</span>
        </div>

        {error && (
          <p role="alert" className="mb-6 rounded-xl border border-red-200 bg-red-50 p-4 text-sm font-medium text-red-800">
            {error}
          </p>
        )}

        {loading ? (
          <div className="space-y-3" aria-label="Loading doctors">
            <div className="h-32 rounded-2xl bg-surface" />
            <div className="h-32 rounded-2xl bg-surface" />
            <div className="h-32 rounded-2xl bg-surface" />
          </div>
        ) : doctors.length ? (
          <div className="space-y-3">
            {doctors.map((doctor, index) => (
              <article
                key={doctor.id}
                data-reveal
                style={{ "--reveal-delay": `${Math.min(index * 55, 220)}ms` } as React.CSSProperties}
                className="grid gap-5 rounded-2xl border border-border bg-surface p-5 transition-colors hover:border-primary/50 md:grid-cols-[auto_1fr_auto] md:items-center md:p-6"
              >
                <div
                  aria-hidden="true"
                  className="grid size-14 place-items-center rounded-xl border border-border bg-card text-base font-bold text-primary"
                >
                  {getInitials(doctor.full_name)}
                </div>

                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <h3 className="text-lg font-semibold text-foreground">{doctor.full_name}</h3>
                    <span className="rounded-full bg-primary/15 px-2.5 py-0.5 text-xs font-semibold text-primary">
                      {doctor.specialty_name}
                    </span>
                  </div>
                  <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-muted-foreground">
                    {doctor.bio || "Patient-centered in-person consultation with unhurried diagnostic discussion."}
                  </p>
                  <p className="mt-2.5 inline-flex items-center gap-1.5 text-xs font-medium tabular-nums text-muted-foreground">
                    <Clock3 size={14} className="text-primary" aria-hidden="true" />
                    {doctor.consultation_minutes} min visit · In-person clinic consultation
                  </p>
                </div>

                <Button asChild className="md:justify-self-end">
                  <Link href={`/doctors/${doctor.id}`}>
                    View open times
                    <ArrowRight size={16} aria-hidden="true" />
                  </Link>
                </Button>
              </article>
            ))}
          </div>
        ) : (
          !error && (
            <div className="rounded-2xl border border-border bg-surface px-6 py-16 text-center">
              <h3 className="text-lg font-semibold text-foreground">No clinicians match this search</h3>
              <p className="mx-auto mt-1.5 max-w-md text-sm text-muted-foreground">
                Try searching by another name or clear your specialty filter to view the full directory.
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
                Show all clinicians
              </Button>
            </div>
          )
        )}
      </section>
    </div>
  );
}