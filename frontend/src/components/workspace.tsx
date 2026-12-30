"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { ShieldAlert } from "lucide-react";
import type { Role, User } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { useRequireRole, workspacePath } from "@/components/use-session";

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden="true" className={cn("animate-pulse rounded-2xl bg-surface", className)} />;
}

/** Renders the workspace only for the given role; handles loading, sign-in redirect and wrong-role states. */
export function RoleGate({ role, children }: { role: Role; children: (user: User) => ReactNode }) {
  const state = useRequireRole(role);

  if (state.status === "loading") {
    return (
      <div className="mx-auto max-w-7xl px-5 py-10 sm:px-8" aria-busy="true" aria-label="Loading workspace">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="mt-6 h-28" />
        <Skeleton className="mt-6 h-72" />
      </div>
    );
  }

  if (state.status === "forbidden" || state.status === "error") {
    return (
      <div className="mx-auto flex min-h-[60svh] max-w-xl flex-col items-start justify-center px-5 py-16 sm:px-8">
        <span className="grid size-12 place-items-center rounded-full bg-secondary text-primary">
          <ShieldAlert size={22} aria-hidden="true" />
        </span>
        <h1 className="mt-5 text-3xl font-bold tracking-tight text-foreground">
          {state.status === "forbidden" ? "This workspace isn't for your account" : "We couldn't open this workspace"}
        </h1>
        <p className="mt-3 text-base text-muted-foreground">
          {state.status === "forbidden"
            ? `You're signed in as ${state.user.full_name}. Open your own workspace to continue.`
            : state.message}
        </p>
        <div className="mt-7 flex flex-wrap gap-3">
          {state.status === "forbidden" ? (
            <Button asChild>
              <Link href={workspacePath(state.user.role)}>Open my workspace</Link>
            </Button>
          ) : (
            <Button onClick={() => window.location.reload()}>Try again</Button>
          )}
          <Button variant="secondary" asChild>
            <Link href="/">Back to home</Link>
          </Button>
        </div>
      </div>
    );
  }

  return <>{children(state.user)}</>;
}

type NavItem = { id: string; label: string; badge?: number };

/** Highlights the section currently in view in the workspace side navigation. */
function useActiveSection(ids: string[]) {
  const [active, setActive] = useState(ids[0]);
  const key = ids.join("|");
  useEffect(() => {
    const sections = key
      .split("|")
      .map((id) => document.getElementById(id))
      .filter((el): el is HTMLElement => Boolean(el));
    if (!sections.length) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      const line = window.innerHeight * 0.35;
      const atEnd = window.scrollY > 0 && window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2;
      const passed = sections.filter((section) => section.getBoundingClientRect().top <= line);
      setActive((atEnd ? sections.at(-1)! : (passed.at(-1) ?? sections[0])).id);
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", schedule, { passive: true });
    return () => {
      window.removeEventListener("scroll", schedule);
      cancelAnimationFrame(frame);
    };
  }, [key]);
  return active;
}

export function WorkspaceShell({
  area,
  title,
  description,
  nav,
  actions,
  children,
}: {
  area: string;
  title: string;
  description: ReactNode;
  nav: NavItem[];
  actions?: ReactNode;
  children: ReactNode;
}) {
  const active = useActiveSection(nav.map((item) => item.id));
  return (
    <div className="min-h-[80svh] bg-background pb-20 pt-6 sm:pt-10">
      <div className="mx-auto grid max-w-7xl grid-cols-[minmax(0,1fr)] gap-8 px-5 sm:px-8 lg:grid-cols-[220px_minmax(0,1fr)]">
        <aside className="lg:sticky lg:top-24 lg:h-fit">
          <p className="hidden px-3 text-sm font-semibold text-muted-foreground lg:block">{area}</p>
          <nav
            aria-label={`${area} sections`}
            className="-mx-5 flex gap-1.5 overflow-x-auto px-5 pb-1 [scrollbar-width:none] lg:mx-0 lg:mt-3 lg:flex-col lg:px-0"
          >
            {nav.map((item) => {
              const isActive = active === item.id;
              return (
                <a
                  key={item.id}
                  href={`#${item.id}`}
                  aria-current={isActive ? "true" : undefined}
                  className={cn(
                    "flex min-h-11 shrink-0 items-center justify-between gap-3 rounded-full px-4 text-sm font-semibold transition-colors duration-200 lg:rounded-xl",
                    isActive ? "bg-primary text-primary-foreground" : "bg-surface text-foreground hover:bg-secondary lg:bg-transparent",
                  )}
                >
                  {item.label}
                  {item.badge ? (
                    <span
                      className={cn(
                        "rounded-full px-2 py-0.5 text-xs font-bold tabular-nums",
                        isActive ? "bg-white/20 text-white" : "bg-amber-100 text-amber-900",
                      )}
                    >
                      {item.badge}
                    </span>
                  ) : null}
                </a>
              );
            })}
          </nav>
        </aside>

        <div className="min-w-0">
          <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div className="min-w-0">
              <h1 className="text-[clamp(2.1rem,4vw,3.5rem)] font-semibold leading-[1.04] tracking-[-0.045em] text-foreground">{title}</h1>
              <p className="mt-2 max-w-2xl text-base text-muted-foreground">{description}</p>
            </div>
            {actions ? <div className="shrink-0">{actions}</div> : null}
          </header>
          <div className="mt-8 space-y-14">{children}</div>
        </div>
      </div>
    </div>
  );
}

export function StatStrip({ items, loading }: { items: { label: string; value: number; tone?: "primary" }[]; loading: boolean }) {
  return (
    <section aria-label="Summary" className="grid grid-cols-3 gap-1.5 sm:gap-3">
      {items.map((item) => (
        <div key={item.label} className="flex flex-col justify-between rounded-2xl bg-surface px-3.5 py-3.5 sm:px-5 sm:py-4">
          <p className="text-sm font-medium text-muted-foreground">{item.label}</p>
          {loading ? (
            <span aria-hidden="true" className="mt-2 block h-9 w-12 animate-pulse rounded-lg bg-secondary" />
          ) : (
            <p className={cn("mt-1 text-3xl font-semibold sm:text-4xl tabular-nums tracking-[-0.04em]", item.tone === "primary" ? "text-primary" : "text-foreground")}>
              {item.value}
            </p>
          )}
        </div>
      ))}
    </section>
  );
}

export function SectionHeading({ id, title, description, action }: { id?: string; title: string; description?: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h2 id={id} className="text-2xl font-semibold tracking-[-0.03em] text-foreground sm:text-[1.75rem]">
          {title}
        </h2>
        {description ? <p className="mt-1 max-w-2xl text-sm text-muted-foreground">{description}</p> : null}
      </div>
      {action}
    </div>
  );
}

export function EmptyState({ title, body, action }: { title: string; body?: string; action?: ReactNode }) {
  return (
    <div className="rounded-2xl bg-surface px-6 py-12 text-center">
      <p className="text-base font-semibold text-foreground">{title}</p>
      {body ? <p className="mx-auto mt-1.5 max-w-md text-sm text-muted-foreground">{body}</p> : null}
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  );
}
