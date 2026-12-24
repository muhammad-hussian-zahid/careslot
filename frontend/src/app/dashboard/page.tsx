"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/api";
import { workspacePath } from "@/components/use-session";
import { Skeleton } from "@/components/workspace";

export default function DashboardPage() {
  const router = useRouter();
  useEffect(() => {
    api
      .session()
      .then((user) => router.replace(user ? workspacePath(user.role) : "/login?next=%2Fdashboard"))
      .catch(() => router.replace("/login"));
  }, [router]);
  return (
    <div className="mx-auto max-w-7xl px-5 py-10 sm:px-8" aria-busy="true" aria-label="Opening your workspace">
      <Skeleton className="h-10 w-64" />
      <Skeleton className="mt-6 h-28" />
    </div>
  );
}
