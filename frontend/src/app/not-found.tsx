import type { Metadata } from "next";
import Link from "next/link";
import { SlotWindow } from "@/components/slot-window";
import { Button, ButtonArrow } from "@/components/ui/button";

export const metadata: Metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <section className="px-2 pb-2 sm:px-3 sm:pb-3">
      <div className="mx-auto grid max-w-[1800px] overflow-hidden rounded-3xl bg-primary text-white lg:min-h-[min(calc(100svh-98px),820px)] lg:grid-cols-2">
        <div className="flex flex-col justify-center px-5 py-14 sm:px-10 lg:pl-[max(2.5rem,calc((100vw-1280px)/2+20px))]">
          <h1 className="text-[clamp(2.75rem,6vw,6rem)] font-semibold leading-[0.96] tracking-[-0.055em]">Nothing booked here</h1>
          <p className="mt-6 max-w-[40ch] text-lg leading-relaxed">This page doesn&apos;t exist, or it has moved. The doctors are still where you left them.</p>
          <div className="mt-9 flex flex-wrap gap-3">
            <Button asChild size="lg" variant="light">
              <Link href="/doctors">
                Find a doctor
                <ButtonArrow tone="dark" />
              </Link>
            </Button>
            <Button asChild size="lg" variant="ghost" className="text-white hover:bg-white/10 hover:text-white">
              <Link href="/">Back to home</Link>
            </Button>
          </div>
        </div>
        <SlotWindow src="/images/clinic-reception.jpg" alt="A quiet clinic reception desk" sizes="(min-width: 1024px) 50vw, 100vw" imageClassName="object-[55%_50%]" className="m-1 h-[380px] sm:m-2 sm:h-[520px] lg:h-auto">
          <p className="flex h-full items-end p-4 text-[clamp(1.75rem,4vw,3.5rem)] font-semibold leading-none tracking-[-0.05em] tabular-nums text-[#00111e] sm:p-5">404</p>
        </SlotWindow>
      </div>
    </section>
  );
}
