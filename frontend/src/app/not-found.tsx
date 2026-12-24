import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <div className="flex min-h-[70svh] items-center bg-background py-16">
      <div className="mx-auto max-w-2xl px-5 sm:px-8">
        <p className="text-sm font-semibold text-primary">Page not found</p>
        <h1 className="mt-2 text-4xl font-semibold tracking-tight text-foreground sm:text-5xl">
          This clinic page does not exist.
        </h1>
        <p className="mt-4 text-base text-muted-foreground">
          The link may have moved, or the address might be typed incorrectly. Return to the CareSlot home page or browse available clinicians.
        </p>
        <div className="mt-7 flex flex-wrap gap-3">
          <Button asChild>
            <Link href="/">
              <ArrowLeft size={16} aria-hidden="true" />
              Back to home
            </Link>
          </Button>
          <Button variant="secondary" asChild>
            <Link href="/doctors">Find a doctor</Link>
          </Button>
        </div>
      </div>
    </div>
  );
}
