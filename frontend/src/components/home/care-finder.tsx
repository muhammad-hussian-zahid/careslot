"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { ArrowUpRight, Siren } from "lucide-react";
import { careNeeds, type CareNeed } from "@/lib/care";
import type { Doctor, Specialty } from "@/lib/types";
import { cn } from "@/lib/utils";
import { bookingHref, firstOpening, shortOpening, type Openings } from "@/components/use-openings";

/** Patients pick what is wrong in their own words; the panel answers with the right doctors and their next free time. */
export function CareFinder({ specialties, doctors, openings }: { specialties: Specialty[]; doctors: Doctor[]; openings: Openings }) {
  const needs = careNeeds(specialties);
  const [picked, setPicked] = useState<number | null>(null);
  const active = needs.find((item) => item.specialty.id === picked) ?? needs[0];
  if (!active) return null;

  return (
    <>
      <div data-reveal className="mt-10 grid gap-3 lg:mt-14 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)] lg:gap-4">
        <ul className="flex flex-col gap-2">
          {needs.map((item) => {
            const isActive = item === active;
            return (
              <li key={item.specialty.id} className="lg:flex-1">
                <button
                  type="button"
                  aria-expanded={isActive}
                  aria-controls={`care-${item.specialty.id} care-panel`}
                  onClick={() => setPicked(item.specialty.id)}
                  className="group relative isolate flex w-full cursor-pointer items-center justify-between gap-4 overflow-hidden rounded-2xl bg-surface px-5 py-5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 sm:px-7 lg:h-full lg:min-h-[108px]"
                >
                  <span
                    aria-hidden="true"
                    className={cn("absolute inset-0 -z-10 origin-bottom bg-primary transition-transform duration-500 ease-expo", isActive ? "scale-y-100" : "scale-y-0")}
                  />
                  <span className="min-w-0">
                    <span className={cn("block text-[clamp(1.4rem,2.9vw,2.5rem)] font-semibold leading-[1.1] tracking-[-0.04em] transition-colors duration-300", isActive ? "text-white" : "text-foreground group-hover:text-accent")}>
                      {item.need}
                    </span>
                    <span className={cn("mt-1 block text-base transition-colors duration-300", isActive ? "text-[#b6d0e4]" : "text-muted-foreground")}>{item.specialty.name}</span>
                  </span>
                  <span
                    aria-hidden="true"
                    className={cn("grid size-11 shrink-0 place-items-center rounded-full transition-[background-color,color,transform] duration-500 ease-expo", isActive ? "rotate-90 bg-[#4bbedd] text-[#00111e] lg:rotate-45" : "bg-white text-primary")}
                  >
                    <ArrowUpRight size={20} />
                  </span>
                </button>
                <div className="collapse-grid lg:hidden" data-open={isActive} id={`care-${item.specialty.id}`} inert={!isActive}>
                  <div>
                    <CareCard item={item} doctors={doctors} openings={openings} className="mt-2 min-h-[440px]" />
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
        <div id="care-panel" aria-live="polite" className="hidden lg:block">
          <CareCard key={active.specialty.id} item={active} doctors={doctors} openings={openings} className="h-full min-h-[620px]" />
        </div>
      </div>

      <div data-reveal className="mt-3 flex flex-col gap-4 rounded-2xl bg-[#00111e] p-5 text-white sm:flex-row sm:items-center sm:p-7 lg:mt-4">
        <span aria-hidden="true" className="grid size-12 shrink-0 place-items-center rounded-full bg-[#ff9d92] text-[#00111e]">
          <Siren size={22} />
        </span>
        <div>
          <h3 className="text-xl font-semibold tracking-tight">Is it an emergency?</h3>
          <p className="mt-1 max-w-[75ch] text-base leading-relaxed">
            Don&apos;t wait for a slot. For severe chest pain, trouble breathing or heavy bleeding, go to the nearest emergency department now.
          </p>
        </div>
      </div>
    </>
  );
}

function CareCard({ item, doctors, openings, className }: { item: CareNeed; doctors: Doctor[]; openings: Openings; className?: string }) {
  const team = doctors
    .filter((doctor) => doctor.specialty_id === item.specialty.id)
    .map((doctor) => ({ doctor, next: firstOpening(openings[doctor.id]) }))
    .sort((a, b) => (a.next?.slot.starts_at ?? "~").localeCompare(b.next?.slot.starts_at ?? "~"));

  return (
    <div className={cn("relative isolate flex flex-col justify-end overflow-hidden rounded-3xl bg-[#0d4c7a] p-3 sm:p-4", className)}>
      <div className="care-photo absolute inset-0 -z-10">
        <Image src={item.image} alt={item.alt} fill sizes="(min-width: 1024px) 46vw, 100vw" className="object-cover" />
      </div>
      <div className="rounded-2xl bg-white p-5 sm:p-6">
        <p className="text-base text-foreground">{item.specialty.description || `Doctors for ${item.specialty.name.toLowerCase()}`}</p>
        <ul className="mt-3 space-y-2">
          {team.slice(0, 2).map(({ doctor, next }) => (
            <li key={doctor.id}>
              <Link
                href={bookingHref(doctor.id, next?.slot.starts_at)}
                className="group/row flex min-h-14 items-center justify-between gap-3 rounded-xl bg-[#dce9f4] py-2 pl-4 pr-2 transition-colors duration-300 hover:bg-[#cfe1ef] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                <span className="min-w-0 truncate text-base font-semibold text-foreground">{doctor.full_name}</span>
                <span className="flex min-h-10 shrink-0 items-center rounded-lg bg-primary px-3.5 text-sm font-semibold tabular-nums text-white transition-colors duration-300 group-hover/row:bg-[#00111e]">
                  {next ? shortOpening(next) : "See times"}
                </span>
              </Link>
            </li>
          ))}
        </ul>
        <Link href={`/doctors?specialty=${item.specialty.id}`} className="mt-3 inline-flex min-h-11 items-center gap-1.5 text-base font-semibold text-primary underline-offset-4 hover:underline">
          {team.length > 2 ? `See all ${team.length} doctors` : team.length ? `${item.specialty.name} times` : "No doctor here yet, see the directory"}
          <ArrowUpRight size={18} aria-hidden="true" />
        </Link>
      </div>
    </div>
  );
}
