"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { ArrowUpRight, LogOut, Menu, X } from "lucide-react";
import { api } from "@/lib/api";
import type { User } from "@/lib/types";
import { Button } from "@/components/ui/button";

function CareSlotMark() {
  return (
    <svg width="32" height="32" viewBox="0 0 32 32" fill="none" aria-hidden="true" className="shrink-0">
      <rect width="32" height="32" rx="9" fill="#0B425E" />
      <path
        d="M19.5 9.5C15.634 9.5 12.5 12.634 12.5 16.5C12.5 20.366 15.634 23.5 19.5 23.5"
        stroke="#FFFFFF"
        strokeWidth="2.3"
        strokeLinecap="round"
      />
      <circle cx="21" cy="16.5" r="3" fill="#2DD4BF" />
    </svg>
  );
}

export function SiteHeader() {
  const pathname = usePathname();
  const [user, setUser] = useState<User | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const firstMobileLinkRef = useRef<HTMLAnchorElement>(null);

  useEffect(() => {
    let active = true;
    api
      .me()
      .then((me) => {
        if (active) setUser(me);
      })
      .catch(() => {
        if (active) setUser(null);
      });
    return () => {
      active = false;
    };
  }, [pathname]);

  useEffect(() => {
    if (!menuOpen) return;
    firstMobileLinkRef.current?.focus();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMenuOpen(false);
        toggleRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [menuOpen]);

  async function signOut() {
    try {
      await api.logout();
    } finally {
      setUser(null);
      setMenuOpen(false);
      window.location.assign("/");
    }
  }

  const dashboardPath =
    user?.role === "doctor" ? "/doctor" : user?.role === "admin" ? "/admin" : "/appointments";
  const workspaceLabel =
    user?.role === "patient"
      ? "My appointments"
      : user?.role === "doctor"
        ? "Doctor workspace"
        : "Admin console";

  return (
    <header className="sticky top-0 z-40 bg-background">
      <div className="mx-auto flex h-[74px] max-w-7xl items-center justify-between gap-4 px-5 sm:px-8">
        <Link
          href="/"
          className="inline-flex shrink-0 items-center gap-2.5 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          aria-label="CareSlot home"
        >
          <CareSlotMark />
          <span className="text-[19px] font-semibold tracking-tight text-foreground">CareSlot</span>
        </Link>

        <nav className="hidden items-center gap-7 whitespace-nowrap lg:flex" aria-label="Main navigation">
          <Link
            href="/doctors"
            className="text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
          >
            Clinicians
          </Link>
          <Link
            href="/#specialties"
            className="text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
          >
            Specialties
          </Link>
          <Link
            href="/#workflow"
            className="text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
          >
            How it works
          </Link>
          <Link
            href="/#faq"
            className="text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
          >
            Questions
          </Link>
          {user && (
            <Link
              href={dashboardPath}
              className="text-sm font-semibold text-primary transition-colors hover:text-accent"
            >
              {workspaceLabel}
            </Link>
          )}
        </nav>

        <div className="hidden shrink-0 items-center gap-3 whitespace-nowrap lg:flex">
          {user ? (
            <>
              <span className="max-w-40 truncate text-sm font-medium text-muted-foreground">
                {user.full_name}
              </span>
              <Button variant="secondary" size="sm" onClick={signOut}>
                <LogOut size={14} aria-hidden="true" />
                Sign out
              </Button>
            </>
          ) : (
            <>
              <Link
                href="/login"
                className="px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
              >
                Sign in
              </Link>
              <Button asChild>
                <Link href="/doctors">
                  <span>Book a visit</span>
                  <span className="grid size-6 place-items-center rounded-full bg-primary-foreground text-primary transition-transform duration-200 group-hover:translate-x-0.5">
                    <ArrowUpRight size={13} aria-hidden="true" />
                  </span>
                </Link>
              </Button>
            </>
          )}
        </div>

        <button
          ref={toggleRef}
          type="button"
          className="grid size-11 cursor-pointer place-items-center rounded-full border border-border bg-surface text-foreground transition-colors hover:border-primary/50 lg:hidden"
          onClick={() => setMenuOpen((prev) => !prev)}
          aria-label={menuOpen ? "Close navigation" : "Open navigation"}
          aria-expanded={menuOpen}
          aria-controls="mobile-nav-drawer"
        >
          {menuOpen ? <X size={19} aria-hidden="true" /> : <Menu size={19} aria-hidden="true" />}
        </button>
      </div>

      {menuOpen && (
        <div id="mobile-nav-drawer" className="bg-surface px-5 py-6 lg:hidden">
          <div className="mx-auto flex max-w-7xl flex-col gap-2">
            <Link
              ref={firstMobileLinkRef}
              onClick={() => setMenuOpen(false)}
              className="rounded-xl px-3 py-2.5 text-base font-medium text-foreground hover:bg-card"
              href="/doctors"
            >
              Clinicians
            </Link>
            <Link
              onClick={() => setMenuOpen(false)}
              className="rounded-xl px-3 py-2.5 text-base font-medium text-foreground hover:bg-card"
              href="/#specialties"
            >
              Specialties
            </Link>
            <Link
              onClick={() => setMenuOpen(false)}
              className="rounded-xl px-3 py-2.5 text-base font-medium text-foreground hover:bg-card"
              href="/#workflow"
            >
              How it works
            </Link>
            <Link
              onClick={() => setMenuOpen(false)}
              className="rounded-xl px-3 py-2.5 text-base font-medium text-foreground hover:bg-card"
              href="/#faq"
            >
              Questions
            </Link>
            {user ? (
              <>
                <Link
                  onClick={() => setMenuOpen(false)}
                  className="rounded-xl px-3 py-2.5 text-base font-semibold text-primary hover:bg-card"
                  href={dashboardPath}
                >
                  {workspaceLabel}
                </Link>
                <button
                  type="button"
                  onClick={signOut}
                  className="mt-2 flex items-center gap-2 rounded-full border border-red-200 bg-red-50 px-4 py-2.5 text-left text-sm font-semibold text-red-800"
                >
                  <LogOut size={16} aria-hidden="true" />
                  Sign out
                </button>
              </>
            ) : (
              <div className="mt-3 grid grid-cols-2 gap-3">
                <Button variant="secondary" asChild>
                  <Link href="/login" onClick={() => setMenuOpen(false)}>
                    Sign in
                  </Link>
                </Button>
                <Button asChild>
                  <Link href="/register" onClick={() => setMenuOpen(false)}>
                    Get started
                  </Link>
                </Button>
              </div>
            )}
          </div>
        </div>
      )}
    </header>
  );
}