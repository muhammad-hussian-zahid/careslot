"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { LogOut, Menu, X } from "lucide-react";
import { api } from "@/lib/api";
import type { User } from "@/lib/types";
import { onAppEvent } from "@/lib/events";
import { cn } from "@/lib/utils";
import { Button, ButtonArrow } from "@/components/ui/button";
import { workspacePath } from "@/components/use-session";

const NAV = [
  { href: "/doctors", label: "Find a doctor" },
  { href: "/#specialties", label: "Specialties" },
  { href: "/#workflow", label: "How it works" },
  { href: "/#faq", label: "Questions" },
];

export function CareSlotMark({ className }: { className?: string }) {
  return (
    <svg width="32" height="32" viewBox="0 0 32 32" fill="none" aria-hidden="true" className={cn("shrink-0", className)}>
      <rect width="32" height="32" rx="9" fill="#013A65" />
      <path d="M19.5 9.5C15.634 9.5 12.5 12.634 12.5 16.5C12.5 20.366 15.634 23.5 19.5 23.5" stroke="#FFFFFF" strokeWidth="2.3" strokeLinecap="round" />
      <circle cx="21" cy="16.5" r="3" fill="#4BBEDD" />
    </svg>
  );
}

export function SiteHeader() {
  const pathname = usePathname();
  const [user, setUser] = useState<User | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const firstMobileLinkRef = useRef<HTMLAnchorElement>(null);

  useEffect(() => {
    let active = true;
    const check = () =>
      api
        .session()
        .then((me) => active && setUser(me))
        .catch(() => active && setUser(null));
    void check();
    setMenuOpen(false);
    const stop = onAppEvent("session", check);
    return () => {
      active = false;
      stop();
    };
  }, [pathname]);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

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
    const onResize = () => window.innerWidth >= 1024 && setMenuOpen(false);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("resize", onResize);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("resize", onResize);
    };
  }, [menuOpen]);

  async function signOut() {
    try {
      await api.logout();
    } catch {
      // The session cookies are cleared by the proxy either way.
    } finally {
      setUser(null);
      setMenuOpen(false);
      window.location.assign("/");
    }
  }

  const dashboardPath = user ? workspacePath(user.role) : "/login";
  const workspaceLabel = user?.role === "patient" ? "My appointments" : user?.role === "doctor" ? "Doctor workspace" : "Admin console";
  const isCurrent = (href: string) => !href.includes("#") && (pathname === href || pathname.startsWith(`${href}/`));

  return (
    <header
      className={cn(
        "sticky top-0 z-40 bg-background transition-shadow duration-300",
        scrolled && !menuOpen && "shadow-[0_1px_0_hsl(var(--border))]",
      )}
    >
      <div className="mx-auto flex h-[74px] max-w-7xl items-center justify-between gap-4 px-5 sm:px-8">
        <Link
          href="/"
          className="inline-flex shrink-0 items-center gap-2.5 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
          aria-label="CareSlot home"
        >
          <CareSlotMark />
          <span className="text-[19px] font-bold tracking-tight text-foreground">CareSlot</span>
        </Link>

        <nav className="hidden items-center gap-1 whitespace-nowrap lg:flex" aria-label="Main">
          {NAV.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              aria-current={isCurrent(item.href) ? "page" : undefined}
              className={cn(
                "group/nav relative rounded-full px-3.5 py-2 text-[15px] font-medium transition-colors duration-200",
                isCurrent(item.href) ? "text-primary" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {item.label}
              <span
                aria-hidden="true"
                className={cn(
                  "absolute inset-x-3.5 -bottom-0.5 h-0.5 origin-left rounded-full bg-primary transition-transform duration-500 ease-expo",
                  isCurrent(item.href) ? "scale-x-100" : "scale-x-0 group-hover/nav:scale-x-100",
                )}
              />
            </Link>
          ))}
        </nav>

        <div className="hidden shrink-0 items-center gap-2 whitespace-nowrap lg:flex">
          {user ? (
            <>
              <Link
                href={dashboardPath}
                className="rounded-full px-3.5 py-2 text-[15px] font-semibold text-primary transition-colors hover:bg-secondary"
              >
                {workspaceLabel}
              </Link>
              <Button variant="secondary" size="sm" onClick={signOut} title={`Signed in as ${user.full_name}`}>
                <LogOut size={14} aria-hidden="true" />
                Sign out
              </Button>
            </>
          ) : (
            <>
              <Link href="/login" className="rounded-full px-3.5 py-2 text-[15px] font-medium text-muted-foreground transition-colors hover:text-foreground">
                Sign in
              </Link>
              <Button asChild>
                <Link href="/doctors">
                  Book a visit
                  <ButtonArrow />
                </Link>
              </Button>
            </>
          )}
        </div>

        <button
          ref={toggleRef}
          type="button"
          className="grid size-11 cursor-pointer place-items-center rounded-full bg-surface text-foreground transition-colors hover:bg-secondary lg:hidden"
          onClick={() => setMenuOpen((prev) => !prev)}
          aria-label={menuOpen ? "Close menu" : "Open menu"}
          aria-expanded={menuOpen}
          aria-controls="mobile-nav"
        >
          {menuOpen ? <X size={19} aria-hidden="true" /> : <Menu size={19} aria-hidden="true" />}
        </button>
      </div>

      <div
        id="mobile-nav"
        hidden={!menuOpen}
        className="mobile-nav fixed inset-x-0 bottom-0 top-[74px] overflow-y-auto bg-background px-5 pb-10 pt-4 lg:hidden"
      >
        <nav aria-label="Mobile" className="flex flex-col">
          {NAV.map((item, index) => (
            <Link
              key={item.href}
              ref={index === 0 ? firstMobileLinkRef : undefined}
              href={item.href}
              onClick={() => setMenuOpen(false)}
              aria-current={isCurrent(item.href) ? "page" : undefined}
              style={{ "--i": index } as React.CSSProperties}
              className="mobile-nav-item flex min-h-14 items-center border-b border-border/70 text-2xl font-semibold tracking-tight text-foreground"
            >
              {item.label}
            </Link>
          ))}
          {user && (
            <Link
              href={dashboardPath}
              onClick={() => setMenuOpen(false)}
              style={{ "--i": NAV.length } as React.CSSProperties}
              className="mobile-nav-item flex min-h-14 items-center border-b border-border/70 text-2xl font-semibold tracking-tight text-primary"
            >
              {workspaceLabel}
            </Link>
          )}
        </nav>
        <div className="mt-8 grid gap-3">
          {user ? (
            <>
              <p className="text-sm text-muted-foreground">Signed in as {user.full_name}</p>
              <Button variant="secondary" size="lg" onClick={signOut}>
                <LogOut size={16} aria-hidden="true" />
                Sign out
              </Button>
            </>
          ) : (
            <>
              <Button asChild size="lg">
                <Link href="/doctors" onClick={() => setMenuOpen(false)}>
                  Book a visit
                  <ButtonArrow />
                </Link>
              </Button>
              <Button variant="secondary" size="lg" asChild>
                <Link href="/login" onClick={() => setMenuOpen(false)}>
                  Sign in
                </Link>
              </Button>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
