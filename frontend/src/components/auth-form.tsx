"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Eye, EyeOff, LockKeyhole, Mail, UserRound } from "lucide-react";
import { toast } from "sonner";
import { api, errorMessage } from "@/lib/api";
import { safeNextPath } from "@/lib/format";
import { SlotWindow } from "@/components/slot-window";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function AuthForm({ mode }: { mode: "login" | "register" }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const registering = mode === "register";
  const [nextPath, setNextPath] = useState<string | null>(null);

  useEffect(() => {
    setNextPath(safeNextPath(new URLSearchParams(window.location.search).get("next")));
  }, []);
  const switchHref = `${registering ? "/login" : "/register"}${nextPath ? `?next=${encodeURIComponent(nextPath)}` : ""}`;

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email")).trim();
    const password = String(form.get("password"));
    const name = String(form.get("name") ?? "").trim();

    if (registering && name.length < 2) {
      setError("Please enter your full name (at least 2 characters).");
      return;
    }

    setBusy(true);
    setError("");
    try {
      if (registering) await api.register(email, name, password);
      else await api.login(email, password);
      toast.success(registering ? "Your account is ready." : "Signed in.");
      router.push(nextPath ?? "/dashboard");
      router.refresh();
    } catch (reason) {
      setError(errorMessage(reason, "Unable to continue. Please try again."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-[calc(100svh-74px)] bg-background py-8 sm:py-12">
      <div className="mx-auto grid max-w-7xl items-stretch gap-8 px-5 sm:px-8 md:grid-cols-12">
        <div className="flex flex-col justify-center md:col-span-6 lg:col-span-5">
          <h1 className="text-[clamp(2.25rem,4.4vw,3.75rem)] font-semibold leading-[1.02] tracking-[-0.045em] text-foreground">
            {registering ? "Create your patient account" : "Sign in to CareSlot"}
          </h1>
          <p className="mt-2.5 text-base text-muted-foreground">
            {registering
              ? "Book in-person clinic visits and manage reschedules in one place."
              : "Access your upcoming visits, clinic schedules, or workspace."}
          </p>

          <form onSubmit={submit} className="mt-7 space-y-4 rounded-3xl bg-surface p-6 sm:p-7">
            {registering && (
              <label className="block">
                <span className="mb-1.5 block text-sm font-semibold text-foreground">Full name</span>
                <span className="relative block">
                  <UserRound
                    size={16}
                    className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground"
                    aria-hidden="true"
                  />
                  <Input
                    required
                    name="name"
                    minLength={2}
                    maxLength={160}
                    autoComplete="name"
                    placeholder="Sara Ahmed"
                    className="bg-card pl-10"
                  />
                </span>
              </label>
            )}

            <label className="block">
              <span className="mb-1.5 block text-sm font-semibold text-foreground">Email address</span>
              <span className="relative block">
                <Mail
                  size={16}
                  className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground"
                  aria-hidden="true"
                />
                <Input
                  required
                  name="email"
                  type="email"
                  autoComplete="email"
                  placeholder="sara@careslot.dev"
                  className="bg-card pl-10"
                />
              </span>
            </label>

            <label className="block">
              <span className="mb-1.5 block text-sm font-semibold text-foreground">Password</span>
              <span className="relative block">
                <LockKeyhole
                  size={16}
                  className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground"
                  aria-hidden="true"
                />
                <Input
                  required
                  name="password"
                  type={showPassword ? "text" : "password"}
                  minLength={registering ? 10 : 1}
                  autoComplete={registering ? "new-password" : "current-password"}
                  placeholder={registering ? "At least 10 characters" : "Enter your password"}
                  className="bg-card pl-10 pr-11"
                  aria-describedby={registering ? "password-rule" : undefined}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  className="absolute right-2 top-1/2 grid size-8 -translate-y-1/2 cursor-pointer place-items-center rounded text-muted-foreground hover:text-foreground"
                >
                  {showPassword ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
                </button>
              </span>
              {registering && (
                <span id="password-rule" className="mt-1.5 block text-xs text-muted-foreground">
                  Must be at least 10 characters long.
                </span>
              )}
            </label>

            {nextPath && !error && (
              <p className="rounded-xl bg-secondary px-3.5 py-2.5 text-sm text-foreground">
                {registering ? "Create an account" : "Sign in"} to continue where you left off.
              </p>
            )}

            {error && (
              <p role="alert" className="rounded-xl bg-red-50 px-3.5 py-2.5 text-sm font-medium text-red-800">
                {error}
              </p>
            )}

            <Button size="lg" className="w-full" disabled={busy}>
              {busy ? (registering ? "Creating account…" : "Signing in…") : registering ? "Create account" : "Sign in"}
              <ArrowRight size={16} aria-hidden="true" className="transition-transform duration-300 ease-expo group-hover/button:translate-x-1" />
            </Button>

            <p className="pt-2 text-center text-sm text-muted-foreground">
              {registering ? "Already have an account?" : "New to CareSlot?"}{" "}
              <Link className="font-semibold text-primary hover:underline" href={switchHref}>
                {registering ? "Sign in" : "Create an account"}
              </Link>
            </p>
          </form>
        </div>

        <SlotWindow
          src={registering ? "/images/clinic-stethoscope.jpg" : "/images/clinic-scrubs.jpg"}
          alt={registering ? "A smiling doctor in a white coat putting on her stethoscope" : "A smiling doctor in blue scrubs with a stethoscope"}
          sizes="(min-width: 1024px) 50vw, 100vw"
          imageClassName={registering ? "object-[50%_20%]" : "object-[50%_20%] [scale:1.16] [translate:7%_4%]"}
          className="hidden min-h-[640px] rounded-3xl border-4 border-primary md:col-span-6 md:grid lg:col-span-7"
        >
          <p className="flex h-full items-end p-5 text-[clamp(1.25rem,2.2vw,2rem)] font-semibold leading-[1.1] tracking-[-0.035em] text-[#00111e]">
            {registering ? "Your first slot is one step away" : "Your visits, right where you left them"}
          </p>
        </SlotWindow>
      </div>
    </div>
  );
}