"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { cn } from "@/lib/utils";

const QUESTIONS = [
  { q: "What does “pending” mean?", a: "The time is already held for you, and the clinic still has to confirm it. You'll see it switch to confirmed in My appointments." },
  { q: "How late can I change a visit?", a: "Up to two hours before it starts. After that, online changes close so the doctor can prepare." },
  { q: "Do I need an account to look?", a: "No. Browse doctors and open times freely. You only sign in when you request a visit." },
  { q: "Which time zone are the times in?", a: "Clinic time in Karachi (PKT), wherever you are when you book." },
  { q: "Who can see my reason for the visit?", a: "Your doctor and the clinic team. Writing one is optional, but it helps them prepare." },
];

export function Questions() {
  const [open, setOpen] = useState(0);
  return (
    <div className="space-y-2">
      {QUESTIONS.map((item, index) => {
        const isOpen = open === index;
        return (
          <div key={item.q} className={cn("rounded-2xl transition-colors duration-500", isOpen ? "bg-[#dce9f4]" : "bg-surface hover:bg-secondary")}>
            <h3>
              <button
                type="button"
                aria-expanded={isOpen}
                aria-controls={`answer-${index}`}
                id={`question-${index}`}
                onClick={() => setOpen(isOpen ? -1 : index)}
                className="flex w-full cursor-pointer items-center justify-between gap-6 rounded-2xl px-5 py-5 text-left text-lg font-semibold tracking-tight text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary sm:px-7 sm:py-6 sm:text-xl"
              >
                {item.q}
                <Plus size={22} aria-hidden="true" className={cn("shrink-0 text-primary transition-transform duration-500 ease-expo", isOpen && "rotate-[135deg]")} />
              </button>
            </h3>
            <div className="collapse-grid" data-open={isOpen} id={`answer-${index}`} role="region" aria-labelledby={`question-${index}`} inert={!isOpen}>
              <div>
                <p className="max-w-[58ch] px-5 pb-6 text-base leading-relaxed text-foreground sm:px-7 sm:pb-7">{item.a}</p>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
