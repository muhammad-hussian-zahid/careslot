import { cn } from "@/lib/utils";
import type { AppointmentStatus } from "@/lib/types";
import { statusLabel } from "@/lib/format";

const styles: Record<AppointmentStatus, string> = {
  pending: "border-amber-200 bg-amber-50 text-amber-900",
  confirmed: "border-[#b6d0e4] bg-[#e6f0f8] text-primary",
  completed: "border-border bg-secondary text-foreground",
  cancelled: "border-red-200 bg-red-50 text-red-800",
  no_show: "border-border bg-muted text-muted-foreground",
};

export function StatusBadge({ status }: { status: AppointmentStatus }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold", styles[status])}>
      <span
        aria-hidden="true"
        className={cn(
          "size-1.5 rounded-full",
          status === "confirmed" && "bg-primary",
          status === "pending" && "bg-amber-600",
          status === "completed" && "bg-foreground",
          status === "cancelled" && "bg-red-600",
          status === "no_show" && "bg-muted-foreground",
        )}
      />
      {statusLabel(status)}
    </span>
  );
}
