import Link from "next/link";

export function SiteFooter() {
  return (
    <footer className="bg-[#041e2f] text-white">
      <div className="mx-auto max-w-7xl px-5 pb-8 pt-16 sm:px-8 lg:pt-20">
        <div className="grid gap-10 md:grid-cols-12">
          <div className="md:col-span-5">
            <p className="max-w-sm text-sm leading-relaxed text-[#b7c9d7]">
              CareSlot coordinates real clinic schedules, doctor confirmations, and flexible rescheduling across Asia/Karachi.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-8 sm:grid-cols-3 md:col-span-7">
            <div>
              <h2 className="text-sm font-semibold text-white">Navigation</h2>
              <ul className="mt-3 space-y-2.5 text-sm text-[#b7c9d7]">
                <li>
                  <Link href="/doctors" className="transition-colors hover:text-[#6ce5e8]">
                    Find a doctor
                  </Link>
                </li>
                <li>
                  <Link href="/#specialties" className="transition-colors hover:text-[#6ce5e8]">
                    Specialties
                  </Link>
                </li>
                <li>
                  <Link href="/#workflow" className="transition-colors hover:text-[#6ce5e8]">
                    How it works
                  </Link>
                </li>
                <li>
                  <Link href="/#faq" className="transition-colors hover:text-[#6ce5e8]">
                    Questions
                  </Link>
                </li>
              </ul>
            </div>

            <div>
              <h2 className="text-sm font-semibold text-white">Workspaces</h2>
              <ul className="mt-3 space-y-2.5 text-sm text-[#b7c9d7]">
                <li>
                  <Link href="/login" className="transition-colors hover:text-[#6ce5e8]">
                    Sign in
                  </Link>
                </li>
                <li>
                  <Link href="/register" className="transition-colors hover:text-[#6ce5e8]">
                    Patient registration
                  </Link>
                </li>
                <li>
                  <Link href="/appointments" className="transition-colors hover:text-[#6ce5e8]">
                    My appointments
                  </Link>
                </li>
              </ul>
            </div>

            <div className="col-span-2 sm:col-span-1">
              <h2 className="text-sm font-semibold text-white">Clinic hours</h2>
              <ul className="mt-3 space-y-2 text-sm text-[#b7c9d7]">
                <li>Mon – Fri</li>
                <li className="tabular-nums">09:00 – 17:00 PKT</li>
                <li>Asia/Karachi</li>
              </ul>
            </div>
          </div>
        </div>

        <div className="mt-14 overflow-hidden">
          <svg viewBox="0 0 920 190" role="img" aria-label="CareSlot" className="w-full select-none fill-[#e8eff6]">
            <text
              x="0"
              y="162"
              fontFamily="var(--font-jakarta), system-ui, sans-serif"
              fontSize="196"
              fontWeight="700"
              letterSpacing="-8"
            >
              CareSlot
            </text>
          </svg>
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
          </p>
        </div>
      </div>
    </footer>
  );
}
