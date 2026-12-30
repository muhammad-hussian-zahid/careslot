"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { ArrowUpRight, Search } from "lucide-react";
import { api } from "@/lib/api";
import { careNeeds } from "@/lib/care";
import { formatLongDay, formatTime, formatWeekdayShort } from "@/lib/format";
import type { Doctor, Specialty } from "@/lib/types";
import { CareFinder } from "@/components/home/care-finder";
import { OpeningsBoard } from "@/components/home/openings-board";
import { Questions } from "@/components/home/questions";
import { SlotOpens } from "@/components/home/slot-opens";
import { VisitStory } from "@/components/home/visit-story";
import { SlotWindow } from "@/components/slot-window";
import { Button, ButtonArrow } from "@/components/ui/button";
import { bookingHref, firstOpening, useNextOpening, useOpenings } from "@/components/use-openings";
import { useScrollReveals } from "@/components/use-scroll-reveals";

const HEADING = "text-[clamp(2.25rem,5.2vw,4.5rem)] font-semibold leading-[1.02] tracking-[-0.045em] text-foreground";

const STAFF = [
  {
    title: "Doctors set the hours",
    body: "Weekly hours, time off and visit length live in one place. Patients only ever see what's left.",
    cta: "Doctor workspace",
    href: "/doctor",
    src: "/images/clinic-doctor-laptop.jpg",
    alt: "A smiling doctor with a stethoscope at his laptop",
    position: "object-[60%_0%]",
  },
  {
    title: "Clinics run the directory",
    body: "Add doctors, group them by specialty, and follow every booking from request to visit.",
    cta: "Admin console",
    href: "/admin",
    src: "/images/clinic-team.jpg",
    alt: "A clinic team of five in scrubs and white coats",
    position: "object-[45%_35%]",
  },
];

export function HomeExperience() {
  const router = useRouter();
  const [specialties, setSpecialties] = useState<Specialty[]>([]);
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const [query, setQuery] = useState("");
  const { openings, loading } = useOpenings(doctors);
  const next = useNextOpening(doctors, openings);

  useScrollReveals([specialties.length, doctors.length, failed]);

  useEffect(() => {
    let active = true;
    Promise.all([api.specialties(), api.doctors("page=1&page_size=100")])
      .then(([specialtyData, doctorData]) => {
        if (!active) return;
        setSpecialties(specialtyData);
        setDoctors(doctorData);
      })
      .catch(() => active && setFailed(true))
      .finally(() => active && setLoaded(true));
    return () => {
      active = false;
    };
  }, []);

  const boardLoading = !loaded || (doctors.length > 0 && loading);
  const openCount = useMemo(
    () => Object.values(openings).reduce((sum, days) => sum + days.reduce((n, day) => n + day.slots.length, 0), 0),
    [openings],
  );

  // The board stays readable with the eight doctors who are free soonest; the care finder knows them all.
  const boardDoctors = useMemo(() => {
    const first = (doctor: Doctor) => firstOpening(openings[doctor.id])?.slot.starts_at ?? "~";
    return doctors.length <= 8 ? doctors : [...doctors].sort((a, b) => first(a).localeCompare(first(b))).slice(0, 8);
  }, [doctors, openings]);

  function goSearch(event: FormEvent) {
    event.preventDefault();
    const value = query.trim();
    router.push(value ? `/doctors?search=${encodeURIComponent(value)}` : "/doctors");
  }

  return (
    <div className="bg-background text-foreground">
      <section className="px-2 sm:px-3">
        <div className="mx-auto grid max-w-[1800px] overflow-hidden rounded-3xl bg-primary text-white lg:min-h-[min(calc(100svh-86px),860px)] lg:grid-cols-[minmax(0,1fr)_minmax(0,1.02fr)]">
          <div className="flex min-w-0 flex-col justify-center px-5 pb-7 pt-9 sm:px-10 sm:pt-16 lg:py-14 lg:pl-[max(2.5rem,calc((100vw-1280px)/2+20px))] lg:pr-10">
            <h1 className="text-[clamp(3rem,6.5vw,6.75rem)] font-semibold leading-[0.94] tracking-[-0.055em]">
              {["Pick a time.", "See a doctor."].map((line, i) => (
                <span key={line} className="hero-line-mask">
                  <span className="hero-line-inner" style={{ "--line-i": i } as React.CSSProperties}>
                    {line}
                  </span>
                </span>
              ))}
            </h1>
            <p data-load style={{ "--load-delay": "260ms" } as React.CSSProperties} className="mt-7 max-w-[42ch] text-lg leading-relaxed text-white">
              CareSlot shows the hours Karachi&apos;s clinic doctors are really free. Choose one and it&apos;s held for you.
            </p>
            <form
              data-load
              style={{ "--load-delay": "340ms" } as React.CSSProperties}
              onSubmit={goSearch}
              role="search"
              className="mt-9 flex max-w-xl items-center gap-2 rounded-full bg-white p-1.5 pl-5 text-foreground transition-shadow duration-300 focus-within:shadow-[0_0_0_4px_#4bbedd]"
            >
              <Search size={18} className="shrink-0 text-muted-foreground" aria-hidden="true" />
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                type="search"
                enterKeyHint="search"
                placeholder="Doctor or specialty"
                aria-label="Search by doctor or specialty"
                className="h-12 min-w-0 flex-1 bg-transparent text-base placeholder:text-muted-foreground focus:outline-none"
              />
              <Button type="submit" size="lg">
                Search
              </Button>
            </form>
            <nav aria-label="Common needs" className="-mx-5 mt-4 flex min-h-11 gap-2 overflow-x-auto px-5 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0">
              {careNeeds(specialties)
                .slice(0, 5)
                .map((item, i) => (
                  <Link
                    key={item.specialty.id}
                    href={`/doctors?specialty=${item.specialty.id}`}
                    data-load
                    style={{ "--load-delay": `${i * 60}ms` } as React.CSSProperties}
                    className="flex min-h-11 shrink-0 items-center rounded-full bg-[#0d4c7a] px-5 text-base font-semibold text-white transition-colors duration-300 hover:bg-[#4bbedd] hover:text-[#00111e] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4bbedd]"
                  >
                    {item.short}
                  </Link>
                ))}
            </nav>
          </div>

          <SlotWindow
            src="/images/clinic-consult-desk.jpg"
            alt="A doctor in a white coat with a stethoscope, listening at her desk"
            sizes="(min-width: 1024px) 52vw, 100vw"
            imageClassName="object-[50%_30%]"
            className="m-1 h-[400px] sm:m-2 sm:h-[600px] lg:h-auto"
          >
            <Link
              href={next ? bookingHref(next.doctor.id, next.slot.starts_at) : "/doctors"}
              className="group flex h-full flex-col justify-between gap-1 p-3.5 text-[#00111e] transition-colors duration-300 hover:bg-white focus-visible:bg-white focus-visible:outline-none sm:p-5"
            >
              <span className="flex items-start justify-between gap-2 text-sm font-semibold sm:text-base">
                {next ? "Next open slot" : "Open slots"}
                <ArrowUpRight size={22} aria-hidden="true" className="shrink-0 transition-transform duration-500 ease-expo group-hover:rotate-45" />
              </span>
              <span className="min-w-0">
                <span className="block whitespace-nowrap text-[clamp(1.3rem,2.7vw,2.6rem)] font-semibold leading-tight tracking-[-0.04em] tabular-nums">
                  {next ? `${formatWeekdayShort(next.day)} ${formatTime(next.slot.starts_at)}` : boardLoading ? "Checking…" : "See all doctors"}
                </span>
                {next && <span className="block truncate text-sm font-medium sm:text-base">{next.doctor.full_name}</span>}
              </span>
            </Link>
          </SlotWindow>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-5 pb-24 pt-24 sm:px-8 lg:pb-36 lg:pt-36" aria-labelledby="open-heading">
        <div data-reveal className="grid gap-5 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] lg:items-end">
          <h2 id="open-heading" className={HEADING}>
            Open this week
          </h2>
          <p className="max-w-[46ch] text-base leading-relaxed lg:justify-self-end lg:text-lg">
            {openCount > 0 ? `${openCount} open times in the next seven days. ` : ""}Every block is a real gap in a doctor&apos;s day. Choose one to book it.
          </p>
        </div>
        {failed ? (
          <div className="mt-10 flex flex-wrap items-center justify-between gap-4 rounded-3xl bg-surface p-6 sm:p-8">
            <p className="text-base">Open times didn&apos;t load. Check your connection and try again.</p>
            <Button onClick={() => window.location.reload()}>Try again</Button>
          </div>
        ) : (
          <OpeningsBoard doctors={boardDoctors} openings={openings} loading={boardLoading} />
        )}
      </section>

      <section id="workflow" className="bg-[#dce9f4] pb-16 pt-20 lg:pb-10 lg:pt-32" aria-labelledby="workflow-heading">
        <div className="mx-auto max-w-7xl px-5 sm:px-8">
          <h2 id="workflow-heading" data-reveal className={`${HEADING} mb-6 lg:mb-20`}>
            One booking, start to finish
          </h2>
          <VisitStory />
        </div>
      </section>

      <SlotOpens />

      {(specialties.length > 0 || !failed) && (
        <section id="specialties" className="mx-auto min-h-[60svh] max-w-7xl px-5 py-24 sm:px-8 lg:py-36" aria-labelledby="specialties-heading">
          <h2 id="specialties-heading" data-reveal className={HEADING}>
            What do you need help with?
          </h2>
          <CareFinder specialties={specialties} doctors={doctors} openings={openings} />
        </section>
      )}

      <section className="px-2 sm:px-3" aria-label="For doctors and clinics">
        <div className="mx-auto flex max-w-[1800px] flex-col gap-2 sm:gap-3 lg:h-[640px] lg:flex-row">
          {STAFF.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="group relative isolate flex h-[460px] min-w-0 basis-0 flex-col justify-end overflow-hidden rounded-3xl text-white transition-[flex-grow] duration-700 ease-expo focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#4bbedd] max-lg:shrink-0 max-lg:basis-auto lg:h-full lg:grow lg:hover:grow-[1.7] lg:focus-visible:grow-[1.7]"
            >
              <Image
                src={item.src}
                alt={item.alt}
                fill
                sizes="(min-width: 1024px) 63vw, 100vw"
                className={`-z-10 object-cover ${item.position} transition-transform duration-1000 ease-expo group-hover:scale-[1.04]`}
              />
              <span aria-hidden="true" className="absolute inset-0 -z-10 bg-[linear-gradient(to_top,rgba(0,17,30,0.88),rgba(0,17,30,0.35)_45%,transparent_75%)]" />
              <span className="block p-6 sm:p-10">
                <span className="block text-[clamp(1.75rem,3.2vw,3rem)] font-semibold leading-[1.05] tracking-[-0.04em]">{item.title}</span>
                <span className="mt-3 block max-w-[40ch] text-base leading-relaxed">{item.body}</span>
                <span className="mt-6 inline-flex items-center gap-2 text-base font-semibold">
                  {item.cta}
                  <ArrowUpRight size={20} aria-hidden="true" className="text-[#4bbedd] transition-transform duration-500 ease-expo group-hover:rotate-45" />
                </span>
              </span>
            </Link>
          ))}
        </div>
      </section>

      <section id="faq" className="mx-auto grid max-w-7xl gap-10 px-5 py-24 sm:px-8 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] lg:gap-20 lg:py-36" aria-labelledby="faq-heading">
        <h2 id="faq-heading" data-reveal className={`${HEADING} lg:sticky lg:top-32 lg:self-start`}>
          Before you book
        </h2>
        <Questions />
      </section>

      <section className="relative isolate overflow-hidden bg-primary text-white" aria-labelledby="close-heading">
        <div className="mx-auto max-w-7xl px-5 pb-52 pt-24 sm:px-8 lg:pb-72 lg:pt-36">
          <h2 id="close-heading" data-reveal className="max-w-[16ch] text-[clamp(2.75rem,8vw,7.5rem)] font-semibold leading-[0.96] tracking-[-0.055em]">
            {next ? `${formatLongDay(next.day).split(",")[0]} at ${formatTime(next.slot.starts_at).replace(/\s/, "\u00a0")} is open` : "A slot is waiting for you"}
          </h2>
          <div data-reveal style={{ "--reveal-delay": "120ms" } as React.CSSProperties} className="mt-10 flex flex-wrap items-center gap-3">
            <Button asChild size="lg" variant="light" className="h-14 px-7 text-base">
              <Link href={next ? bookingHref(next.doctor.id, next.slot.starts_at) : "/doctors"}>
                {next ? `Book ${next.doctor.full_name}` : "Find a doctor"}
                <ButtonArrow tone="dark" />
              </Link>
            </Button>
            {next && (
              <Link href="/doctors" className="rounded-full px-5 py-3 text-base font-semibold underline-offset-4 hover:underline">
                See every doctor
              </Link>
            )}
          </div>
        </div>
        {/* A skyline of slots that grows into the footer. */}
        <div data-reveal aria-hidden="true" className="slot-skyline absolute inset-x-0 bottom-0 -z-10 flex h-44 items-end gap-1 px-1 sm:gap-2 sm:px-2 lg:h-60">
          {[38, 62, 45, 80, 30, 55, 92, 48, 70, 34, 60, 84, 42, 66, 100, 52, 76, 40].map((height, i) => (
            <span
              key={i}
              className={`flex-1 origin-bottom rounded-t-lg sm:rounded-t-2xl ${i > 9 ? "hidden sm:block" : ""} ${i === 6 ? "bg-[#4bbedd]" : "bg-[#041e2f]"}`}
              style={{ height: `${height}%`, "--i": i } as React.CSSProperties}
            />
          ))}
        </div>
      </section>
    </div>
  );
}
