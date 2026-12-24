"use client";

import { useEffect, useRef, useState } from "react";
import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri"];
const TIMES = ["9:00", "10:00", "11:00", "12:00", "1:00", "2:00"];
/** Cells someone else already holds, as "column-row". */
const BOOKED = new Set(["0-0", "0-1", "0-4", "1-3", "1-5", "2-0", "2-2", "2-3", "3-1", "3-2", "4-0", "4-3", "4-4", "4-5"]);

const STEPS = [
  {
    title: "Pick an open time",
    body: "You only see times the doctor is really free. The moment you request one, it's held for you and nobody else can take it.",
    at: [1, 1],
    status: "Held for you",
  },
  {
    title: "The clinic confirms",
    body: "Your doctor reviews the request and confirms it. The new status shows up in My appointments, along with every change made to the visit.",
    at: [1, 1],
    status: "Confirmed",
  },
  {
    title: "Plans change? Move it",
    body: "Pick another open time up to two hours before the visit. Your old slot goes back on the calendar for someone else.",
    at: [3, 4],
    status: "Moved",
  },
] as const;

/** Pinned clinic week: one booking lands, is confirmed, then moves, as the matching step scrolls past. */
export function VisitStory() {
  const [step, setStep] = useState(0);
  const stepRefs = useRef<(HTMLLIElement | null)[]>([]);

  useEffect(() => {
    let frame = 0;
    // The current step is the last one whose top has passed the reading line, so fast scrolling can't skip one.
    const update = () => {
      frame = 0;
      const line = window.innerHeight * (window.innerWidth < 1024 ? 0.78 : 0.62);
      const passed = stepRefs.current.filter((node) => node && node.getBoundingClientRect().top <= line).length;
      setStep(Math.max(0, passed - 1));
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      cancelAnimationFrame(frame);
    };
  }, []);

  const [column, row] = STEPS[step].at;

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] lg:gap-20">
      <div className="sticky top-[74px] z-10 -mx-5 self-start bg-[#dce9f4] px-5 pb-5 pt-4 sm:-mx-8 sm:px-8 lg:order-2 lg:top-[calc(50svh-250px)] lg:mx-0 lg:bg-transparent lg:p-0">
        <div className="rounded-2xl bg-white p-3 sm:rounded-3xl sm:p-6" aria-hidden="true">
          <div className="grid grid-cols-[2.75rem_repeat(5,minmax(0,1fr))] pb-2 text-center text-sm font-semibold text-foreground sm:grid-cols-[3.5rem_repeat(5,minmax(0,1fr))]">
            <span />
            {DAYS.map((d, i) => (
              <span key={d} className={cn("transition-colors duration-500", i === column ? "text-foreground" : "text-muted-foreground")}>
                {d}
              </span>
            ))}
          </div>
          <div className="flex">
            <div className="w-11 shrink-0 sm:w-14">
              {TIMES.map((t) => (
                <span key={t} className="flex h-10 items-center text-[13px] tabular-nums text-muted-foreground sm:h-12 lg:h-16 sm:text-sm">
                  {t}
                </span>
              ))}
            </div>
            <div className="relative grid flex-1 grid-cols-5">
              {TIMES.flatMap((_, r) =>
                DAYS.map((_, c) => {
                  const booked = BOOKED.has(`${c}-${r}`);
                  const released = step === 2 && c === 1 && r === 1;
                  return (
                    <span key={`${c}-${r}`} className="h-10 p-0.5 sm:h-12 lg:h-16 sm:p-1">
                      <span
                        className={cn(
                          "flex h-full items-center justify-center rounded-md text-[13px] font-semibold transition-colors duration-700 sm:rounded-xl",
                          booked ? "bg-[#c3d6e6]" : released ? "bg-[#c9eef7] text-[#0b4a5c]" : "bg-surface",
                        )}
                      >
                        <span className={cn("hidden transition-opacity duration-500 sm:block", released ? "opacity-100 delay-500" : "opacity-0")}>
                          {c === 1 && r === 1 ? "Open" : ""}
                        </span>
                      </span>
                    </span>
                  );
                }),
              )}
              <div
                className="absolute left-0 top-0 h-10 w-1/5 p-0.5 transition-transform duration-1000 ease-expo sm:h-12 lg:h-16 sm:p-1"
                style={{ transform: `translate(${column * 100}%, ${row * 100}%)` }}
              >
                <div
                  key={step}
                  className={cn(
                    "story-block flex h-full items-center justify-center gap-1 lg:flex-col lg:gap-0.5 rounded-md text-center text-[11px] font-bold leading-tight transition-colors duration-500 sm:rounded-xl sm:text-sm",
                    step === 0 ? "bg-[#4bbedd] text-[#00111e]" : "bg-primary text-white",
                  )}
                >
                  {step > 0 && <Check size={16} strokeWidth={3} />}
                  <span className={step > 0 ? "hidden sm:block" : undefined}>{STEPS[step].status}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <ol className="lg:order-1">
        {STEPS.map((item, index) => (
          <li
            key={item.title}
            ref={(node) => {
              stepRefs.current[index] = node;
            }}
            className={cn(
              "flex min-h-[52svh] flex-col justify-start pt-8 transition-opacity duration-500 last:min-h-[40svh] lg:min-h-[64svh] lg:justify-center lg:pt-0 lg:last:min-h-[64svh]",
              step === index ? "opacity-100" : "lg:opacity-55",
            )}
          >
            <h3 className="text-[clamp(1.75rem,3.2vw,2.75rem)] font-semibold leading-[1.08] tracking-[-0.035em] text-foreground">{item.title}</h3>
            <p className="mt-4 max-w-[44ch] text-base leading-relaxed text-foreground lg:text-lg">{item.body}</p>
          </li>
        ))}
      </ol>
    </div>
  );
}
