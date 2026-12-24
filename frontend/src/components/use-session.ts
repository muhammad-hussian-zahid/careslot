"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/api";
import type { Role, User } from "@/lib/types";

export type GateState =
  | { status: "loading" }
  | { status: "ready"; user: User }
  | { status: "forbidden"; user: User }
  | { status: "error"; message: string };

export function workspacePath(role: Role) {
  return role === "admin" ? "/admin" : role === "doctor" ? "/doctor" : "/appointments";
}

/**
 * Resolves the signed-in user for a workspace page. Signed-out visitors are sent to sign in and
 * brought back afterwards; users with another role get a "forbidden" state to explain.
 */
export function useRequireRole(role: Role): GateState {
  const router = useRouter();
  const [state, setState] = useState<GateState>({ status: "loading" });

  useEffect(() => {
    let active = true;
    api
      .session()
      .then((user) => {
        if (!active) return;
        if (!user) {
          const next = `${window.location.pathname}${window.location.search}`;
          router.replace(`/login?next=${encodeURIComponent(next)}`);
          return;
        }
        setState(user.role === role ? { status: "ready", user } : { status: "forbidden", user });
      })
      .catch((reason: unknown) => {
        if (active) setState({ status: "error", message: reason instanceof Error ? reason.message : "Unable to check your session." });
      });
    return () => {
      active = false;
    };
  }, [role, router]);

  return state;
}
