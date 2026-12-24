import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Find a doctor",
  description: "Search doctors by name or specialty and book an open in-person time.",
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
