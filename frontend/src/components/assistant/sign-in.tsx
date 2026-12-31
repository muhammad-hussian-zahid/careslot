"use client";

import { useState } from "react";
import { api, errorMessage } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

/** Sign in or create an account without leaving the conversation. */
export function AssistantSignIn({ onDone }: { onDone: () => void }) {
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email")).trim();
    const password = String(form.get("password"));
    setBusy(true);
    setError("");
    try {
      if (creating) await api.register(email, String(form.get("name")).trim(), password);
      else await api.login(email, password);
      onDone();
    } catch (reason) {
      setError(errorMessage(reason, "Unable to sign in. Please try again."));
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-3 rounded-2xl bg-white p-4 text-foreground">
      <p className="text-[15px] font-semibold">{creating ? "Create your patient account" : "Sign in to continue"}</p>
      {creating && (
        <label className="block text-sm font-medium">
          Full name
          <Input required name="name" minLength={2} maxLength={160} autoComplete="name" className="mt-1 text-base sm:text-sm" />
        </label>
      )}
      <label className="block text-sm font-medium">
        Email address
        <Input required name="email" type="email" autoComplete="email" className="mt-1 text-base sm:text-sm" />
      </label>
      <label className="block text-sm font-medium">
        Password {creating && <span className="font-normal text-muted-foreground">(at least 10 characters)</span>}
        <Input
          required
          name="password"
          type="password"
          minLength={creating ? 10 : 1}
          maxLength={128}
          autoComplete={creating ? "new-password" : "current-password"}
          className="mt-1 text-base sm:text-sm"
        />
      </label>
      {error && (
        <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm font-medium text-red-800">
          {error}
        </p>
      )}
      <Button className="w-full" disabled={busy}>
        {busy ? "One moment…" : creating ? "Create account" : "Sign in"}
      </Button>
      <button
        type="button"
        onClick={() => {
          setCreating((value) => !value);
          setError("");
        }}
        className="min-h-9 w-full cursor-pointer text-sm font-semibold text-primary hover:underline"
      >
        {creating ? "I already have an account" : "I'm new here, create an account"}
      </button>
    </form>
  );
}
