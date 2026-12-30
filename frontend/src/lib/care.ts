import type { Specialty } from "@/lib/types";

export type CareNeed = { specialty: Specialty; need: string; short: string; image: string; alt: string };

/** How patients describe what they need, for the specialties we know. Matched on the specialty name. */
const NEEDS: { match: RegExp; need: string; short: string; image: string; alt: string }[] = [
  {
    match: /family|general|primary/i,
    need: "A general check-up",
    short: "Check-up",
    image: "/images/care-checkup.jpg",
    alt: "A doctor smiling as she talks with a patient across her desk",
  },
  {
    match: /cardio|heart/i,
    need: "Heart or blood pressure",
    short: "Heart",
    image: "/images/care-heart.jpg",
    alt: "A patient's blood pressure being measured with a cuff and stethoscope",
  },
  {
    match: /pediatr|paediatr|child/i,
    need: "Care for my child",
    short: "Child",
    image: "/images/clinic-checkup.jpg",
    alt: "A doctor playing with a child's stuffed toy during a check-up",
  },
  {
    match: /derma|skin/i,
    need: "Skin, hair or nails",
    short: "Skin",
    image: "/images/care-skin.jpg",
    alt: "A doctor talking a patient through her notes",
  },
  {
    match: /ortho|bone|joint/i,
    need: "Back, joint or bone pain",
    short: "Joints",
    image: "/images/care-joints.jpg",
    alt: "A clinician checking a patient's lower back",
  },
];

/** Pairs every specialty with a plain-language need; unknown ones fall back to their own name. */
export function careNeeds(specialties: Specialty[]): CareNeed[] {
  const rank = (specialty: Specialty) => {
    const index = NEEDS.findIndex((item) => item.match.test(specialty.name));
    return index === -1 ? NEEDS.length : index;
  };
  return [...specialties]
    .sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name))
    .map((specialty) => {
      const known = NEEDS[rank(specialty)];
      return {
        specialty,
        need: known?.need ?? specialty.name,
        short: known?.short ?? specialty.name,
        image: known?.image ?? "/images/care-checkup.jpg",
        alt: known?.alt ?? "A doctor talking with a patient across her desk",
      };
    });
}
