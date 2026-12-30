"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useScrollReveals } from "@/components/use-scroll-reveals";

export function SiteFooter() {
  useScrollReveals([usePathname()]);
  return (
    <footer className="bg-[#041e2f] text-white">
      <div className="mx-auto max-w-7xl px-5 pb-8 pt-16 sm:px-8 lg:pt-20">
        <div className="grid gap-10 md:grid-cols-12">
          <div className="md:col-span-5">
            <p className="max-w-sm text-sm leading-relaxed text-[#b7c9d7]">
              Book in-person visits with clinic doctors in Karachi, at times they&apos;re really free.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-8 sm:grid-cols-3 md:col-span-7">
            <div>
              <h2 className="text-sm font-semibold text-white">Navigation</h2>
              <ul className="mt-3 space-y-2.5 text-sm text-[#b7c9d7]">
                <li>
                  <Link href="/doctors" className="transition-colors hover:text-[#4bbedd]">
                    Find a doctor
                  </Link>
                </li>
                <li>
                  <Link href="/#specialties" className="transition-colors hover:text-[#4bbedd]">
                    Specialties
                  </Link>
                </li>
                <li>
                  <Link href="/#workflow" className="transition-colors hover:text-[#4bbedd]">
                    How it works
                  </Link>
                </li>
                <li>
                  <Link href="/#faq" className="transition-colors hover:text-[#4bbedd]">
                    Questions
                  </Link>
                </li>
              </ul>
            </div>

            <div>
              <h2 className="text-sm font-semibold text-white">Workspaces</h2>
              <ul className="mt-3 space-y-2.5 text-sm text-[#b7c9d7]">
                <li>
                  <Link href="/login" className="transition-colors hover:text-[#4bbedd]">
                    Sign in
                  </Link>
                </li>
                <li>
                  <Link href="/register" className="transition-colors hover:text-[#4bbedd]">
                    Patient registration
                  </Link>
                </li>
                <li>
                  <Link href="/appointments" className="transition-colors hover:text-[#4bbedd]">
                    My appointments
                  </Link>
                </li>
              </ul>
            </div>

            <div className="col-span-2 sm:col-span-1">
              <h2 className="text-sm font-semibold text-white">Clinic hours</h2>
              <ul className="mt-3 space-y-2 text-sm text-[#b7c9d7]">
                <li>Mon – Sat, varies by doctor</li>
                <li className="tabular-nums">08:00 – 20:00 PKT</li>
                <li>Karachi, Pakistan</li>
              </ul>
            </div>
          </div>
        </div>

        <div
          data-reveal-wordmark
          role="img"
          aria-label="CareSlot"
          className="wordmark mt-16 flex select-none text-[min(21.5vw,19rem)] font-bold leading-none tracking-[-0.045em] text-[#e8eff6]"
        >
          {"CareSlot".split("").map((letter, i) => (
            <span key={i} aria-hidden="true" className="-mb-[0.1em] -mr-[0.045em] overflow-hidden pb-[0.1em] pr-[0.045em]">
              <span style={{ "--i": i } as React.CSSProperties}>{letter}</span>
            </span>
          ))}
        </div>

        <div className="mt-6 flex flex-col justify-between gap-3 pt-5 text-sm text-[#9cb3c5] sm:flex-row sm:items-center">
          <p>© {new Date().getFullYear()} CareSlot Clinic Scheduling · Times in Asia/Karachi</p>
          <p>
            Clinic photos:{" "}
            <a
              href="https://commons.wikimedia.org/w/index.php?curid=199976176"
              target="_blank"
              rel="noreferrer"
              className="underline decoration-[#335166] underline-offset-4 hover:text-white"
            >
              Shixart1985 (CC BY 2.0)
            </a>
            ,{" "}
            <a href="https://www.pexels.com/license/" target="_blank" rel="noreferrer" className="underline decoration-[#335166] underline-offset-4 hover:text-white">
              Pexels
            </a>{" "}
            and{" "}
            <a href="https://unsplash.com/license" target="_blank" rel="noreferrer" className="underline decoration-[#335166] underline-offset-4 hover:text-white">
              Unsplash
            </a>
          </p>
        </div>
      </div>
    </footer>
  );
}
