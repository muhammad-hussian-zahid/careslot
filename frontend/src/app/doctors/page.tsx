"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Search, X } from "lucide-react";
import { api, errorMessage } from "@/lib/api";
import type { Doctor, Specialty } from "@/lib/types";
import { Button, ButtonArrow } from "@/components/ui/button";
import { Segmented } from "@/components/ui/segmented";
import { WeekStrip } from "@/components/week-strip";
import { useOpenings } from "@/components/use-openings";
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

  const { openings, loading: openingsLoading } = useOpenings(doctors);

  useScrollReveals([doctors, loading]);

  /** Loads the directory for the given filters and mirrors them in the URL so results can be shared. */
  async function loadDoctors(searchValue = search, specialtyValue = specialtyId, updateUrl = true) {
    const current = ++requestId.current;
    setLoading(true);
    setError("");
    const params = new URLSearchParams({ page_size: "100" });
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
      <section className="mx-auto grid max-w-7xl gap-8 px-5 pt-10 sm:px-8 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] lg:items-stretch lg:gap-12 lg:pt-10">
        <div className="min-w-0 self-center">
        <h1 className="text-[clamp(2.75rem,7.5vw,6.5rem)] font-semibold leading-[0.96] tracking-[-0.055em] text-foreground">
          <span className="hero-line-mask">
            <span className="hero-line-inner">Find a doctor</span>
          </span>
        </h1>
        <div className="mt-8 lg:mt-12">
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void loadDoctors();
            }}
            role="search"
            className="flex max-w-3xl items-center gap-2 rounded-full bg-[#dce9f4] p-1.5 pl-5 transition-shadow duration-300 focus-within:shadow-[0_0_0_3px_hsl(var(--primary))] sm:pl-6"
          >
            <Search size={18} className="shrink-0 text-primary" aria-hidden="true" />
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              type="search"
              name="search"
              enterKeyHint="search"
              aria-label="Search by doctor or specialty"
              placeholder="Name or specialty"
              className="h-12 min-w-0 flex-1 bg-transparent text-base text-foreground placeholder:text-muted-foreground focus:outline-none sm:h-14 sm:text-lg"
            />
            <Button type="submit" size="lg" className="sm:h-14 sm:px-8">
              Search
            </Button>
          </form>

          {specialties.length > 0 && (
            <Segmented
              label="Filter by specialty"
              options={[["", "All"] as const, ...specialties.map((item) => [String(item.id), item.name] as const)]}
              value={specialtyId}
              onChange={(next) => {
                setSpecialtyId(next);
                void loadDoctors(search, next);
              }}
              className="mt-4"
            />
          )}
        </div>
        </div>
        <div className="relative hidden min-h-[380px] overflow-hidden rounded-3xl bg-[#0d4c7a] lg:block">
          <Image src="/images/care-checkup.jpg" alt="A doctor smiling as she talks with a patient across her desk" fill priority sizes="(min-width: 1024px) 38vw, 1px" className="photo-drift-hero object-cover object-[40%_30%]" />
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
          <span className="text-sm text-muted-foreground">Next seven days, clinic time in Karachi</span>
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
                className="grid gap-6 rounded-3xl bg-surface p-5 transition-colors duration-500 hover:bg-[#dce9f4] sm:p-7 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:items-center lg:gap-12"
              >
                <div className="flex min-w-0 flex-col items-start">
                  <h3 className="text-[clamp(1.6rem,2.8vw,2.4rem)] font-semibold leading-[1.1] tracking-[-0.04em] text-foreground">{doctor.full_name}</h3>
                  <p className="mt-1 text-base font-semibold text-accent">{doctor.specialty_name}</p>
                  <p className="mt-3 max-w-[52ch] text-base leading-relaxed text-foreground">
                    {doctor.bio || "In-person consultations with time to talk through your symptoms and next steps."}
                  </p>
                  <Button asChild className="mt-5">
                    <Link href={`/doctors/${doctor.id}`} aria-label={`See open times for ${doctor.full_name}`}>
                      {doctor.consultation_minutes}-minute visit, see times
                      <ButtonArrow />
                    </Link>
                  </Button>
                </div>
                <WeekStrip doctor={doctor} days={openings[doctor.id]} loading={openingsLoading} />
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