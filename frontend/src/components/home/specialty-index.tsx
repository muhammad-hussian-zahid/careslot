"use client";

import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import type { Doctor, Specialty } from "@/lib/types";
import { firstOpening, shortOpening, type Openings } from "@/components/use-openings";

/** Specialties as a large type index; each row fills like a slot being taken and shows who is free next. */
export function SpecialtyIndex({ specialties, doctors, openings }: { specialties: Specialty[]; doctors: Doctor[]; openings: Openings }) {
  return (
    <ul className="mt-10 space-y-2 lg:mt-14" data-reveal-stagger>
      {specialties.map((specialty, index) => {
        const team = doctors.filter((d) => d.specialty_id === specialty.id);
        const next = team
          .map((d) => firstOpening(openings[d.id]))
          .filter((o) => o !== null)
          .sort((a, b) => a.slot.starts_at.localeCompare(b.slot.starts_at))[0];
        return (
          <li key={specialty.id} style={{ "--stagger": index } as React.CSSProperties}>
            <Link
              href={`/doctors?specialty=${specialty.id}`}
              className="group relative isolate grid gap-x-6 gap-y-1 overflow-hidden rounded-2xl bg-surface px-5 py-5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 sm:px-8 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)_auto] lg:items-center lg:py-6"
            >
              <span aria-hidden="true" className="absolute inset-0 -z-10 origin-bottom scale-y-0 bg-primary transition-transform duration-500 ease-expo group-hover:scale-y-100 group-focus-visible:scale-y-100" />
              <span className="text-[clamp(1.75rem,4.6vw,4rem)] font-semibold leading-[1.1] tracking-[-0.045em] text-foreground transition-[color,transform] duration-500 ease-expo group-hover:text-white group-focus-visible:text-white lg:group-hover:translate-x-3">
                {specialty.name}
              </span>
              <span className="text-base text-foreground transition-colors duration-300 group-hover:text-white group-focus-visible:text-white">
                {team.length ? team.map((d) => d.full_name).join(", ") : specialty.description}
                <span className="block text-sm text-muted-foreground transition-colors duration-300 group-hover:text-[#b6d0e4] group-focus-visible:text-[#b6d0e4]">
                  {next ? `Next open ${shortOpening(next)}` : "See who's available"}
                </span>
              </span>
              <ArrowUpRight
                size={32}
                strokeWidth={1.75}
                aria-hidden="true"
                className="hidden text-primary transition-[color,transform] duration-500 ease-expo group-hover:rotate-45 group-hover:text-[#4bbedd] group-focus-visible:text-[#4bbedd] lg:block"
              />
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
