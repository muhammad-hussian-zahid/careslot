"use client";

import Image from "next/image";
import { useScrollProgress } from "@/components/use-scroll-progress";

/** One appointment slot in a sentence, which opens into the whole screen as you scroll. */
export function SlotOpens() {
  const ref = useScrollProgress<HTMLElement>();
  return (
    <section ref={ref} className="slot-opens relative motion-safe:h-[230svh]" aria-labelledby="slot-opens-heading">
      <div className="sticky top-0 h-[100svh] overflow-hidden bg-background">
        <p aria-hidden="true" className="slot-opens-words absolute inset-0 text-[clamp(3.25rem,10.5vw,10rem)] font-semibold leading-none tracking-[-0.055em] text-primary">
          <span className="absolute left-0 right-0 top-[15%] text-center lg:right-[60%] lg:top-1/2 lg:-translate-y-1/2 lg:text-right">Your</span>
          <span className="absolute bottom-[12%] left-0 right-0 text-center lg:bottom-auto lg:left-[60%] lg:top-1/2 lg:-translate-y-1/2 lg:text-left">time</span>
        </p>
        <div className="slot-opens-photo absolute inset-0">
          <Image src="/images/clinic-exam-care.jpg" alt="A doctor leans in to hold a child's hands during a visit" fill sizes="100vw" className="object-cover object-[42%_30%] lg:object-[50%_25%]" />
          <div className="absolute inset-0 bg-[linear-gradient(to_top,rgba(0,17,30,0.82),rgba(0,17,30,0.25)_45%,transparent_70%)]" />
          <div className="slot-opens-copy absolute inset-x-0 bottom-0">
            <div className="mx-auto max-w-7xl px-5 pb-14 sm:px-8 lg:pb-20">
              <h2 id="slot-opens-heading" className="max-w-[15ch] text-[clamp(2.25rem,5.6vw,5rem)] font-semibold leading-[1] tracking-[-0.045em] text-white">
                Nobody else is booked in it
              </h2>
              <p className="mt-5 max-w-[46ch] text-base leading-relaxed text-white sm:text-lg">
                Each doctor sets how long a visit lasts, and every slot belongs to one patient. No tokens, no double booking.
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
