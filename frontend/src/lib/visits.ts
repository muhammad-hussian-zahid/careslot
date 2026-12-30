import type { Appointment, AppointmentStatus } from "@/lib/types";

export const isActive = (visit: Appointment) => visit.status === "pending" || visit.status === "confirmed";
export const hasStarted = (visit: Appointment, now = Date.now()) => Date.parse(visit.starts_at) <= now;
export const hasEnded = (visit: Appointment, now = Date.now()) => Date.parse(visit.ends_at) <= now;
/** Still ahead of us, and still going to happen. */
export const isUpcoming = (visit: Appointment, now = Date.now()) => isActive(visit) && !hasEnded(visit, now);

/** The changes the API accepts from here: a visit can only be closed once it has started. */
export function nextStatuses(visit: Appointment, now = Date.now()): AppointmentStatus[] {
  if (visit.status === "pending") return ["confirmed", "cancelled"];
  if (visit.status === "confirmed") return hasStarted(visit, now) ? ["completed", "no_show", "cancelled"] : ["cancelled"];
  return [];
}
