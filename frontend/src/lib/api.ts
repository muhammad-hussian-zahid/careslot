import { clinicMidnight, clinicTodayIso } from "@/lib/format";
import type { ApiError, Appointment, AppointmentEvent, AssistantReply, AssistantToolReply, AssistantTurn, DaySlots, DoneCard, Doctor, DoctorOpenings, Slot, Specialty, TimeOff, User } from "@/lib/types";

/** An API failure with its HTTP status, so callers can react to 401/403 without parsing messages. */
export class RequestError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = "RequestError";
  }
}

export function errorMessage(reason: unknown, fallback: string): string {
  return reason instanceof Error && reason.message ? reason.message : fallback;
}

export function isUnauthenticated(reason: unknown): boolean {
  return reason instanceof RequestError && reason.status === 401;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api/v1${path}`, {
      ...init,
      headers: { "Content-Type": "application/json", ...init?.headers },
    });
  } catch {
    throw new RequestError("Can't reach CareSlot. Check your connection and try again.", 0);
  }
  if (!response.ok) {
    const body = (await response.json().catch(() => ({}))) as ApiError;
    let message = body.error?.message;
    const details = body.error?.details;
    if (body.error?.code === "validation_error" && Array.isArray(details) && details[0]?.msg) {
      const field = Array.isArray(details[0].loc) ? details[0].loc.at(-1) : undefined;
      message = `${typeof field === "string" ? `${field.replace(/_/g, " ")}: ` : ""}${String(details[0].msg).replace(/^Value error, /, "")}`;
    }
    throw new RequestError(
      typeof message === "string" && message ? message : "Something went wrong. Please try again.",
      response.status,
    );
  }
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

const json = (method: string, body?: unknown, extraHeaders?: Record<string, string>): RequestInit => ({
  method,
  body: body === undefined ? undefined : JSON.stringify(body),
  headers: extraHeaders,
});

const PAGE = 100;
const MAX_PAGES = 5;

/**
 * Today's and later visits (soonest first) followed by the most recent earlier ones. Asking for the two
 * halves separately keeps a busy clinic's nearest visits from falling off the end of one long list.
 */
async function visits(path: "/appointments" | "/appointments/admin/all"): Promise<Appointment[]> {
  const today = clinicMidnight(clinicTodayIso()).toISOString();
  const page = (params: Record<string, string>) => request<Appointment[]>(`${path}?${new URLSearchParams({ page_size: String(PAGE), ...params })}`);
  const upcoming = async () => {
    const all: Appointment[] = [];
    for (let number = 1; number <= MAX_PAGES; number++) {
      const batch = await page({ starts_from: today, order: "asc", page: String(number) });
      all.push(...batch);
      if (batch.length < PAGE) break;
    }
    return all;
  };
  const [ahead, earlier] = await Promise.all([upcoming(), page({ starts_before: today, order: "desc" })]);
  return [...ahead, ...earlier];
}

export const api = {
  me: () => request<User>("/auth/me"),
  /** Current user or null; never fails with 401 when signed out. */
  session: () => request<{ user: User | null }>("/auth/session").then((body) => body.user),
  login: (email: string, password: string) => request<{ user: User }>("/auth/login", json("POST", { email, password })),
  register: (email: string, full_name: string, password: string) => request<{ user: User }>("/auth/register", json("POST", { email, full_name, password })),
  logout: () => request<void>("/auth/logout", json("POST")),
  specialties: () => request<Specialty[]>("/specialties"),
  doctors: (params = "") => request<Doctor[]>(`/doctors${params ? `?${params}` : ""}`),
  doctor: (id: string) => request<Doctor>(`/doctors/${id}`),
  slots: (id: string, day: string) => request<Slot[]>(`/doctors/${id}/slots?day=${day}`),
  availabilityRange: (id: string, days = 7, startDay?: string) => {
    const params = new URLSearchParams({ days: String(days) });
    if (startDay) params.set("start_day", startDay);
    return request<DaySlots[]>(`/doctors/${id}/availability-range?${params.toString()}`);
  },
  openings: (ids: number[], days = 7) => {
    const params = new URLSearchParams({ days: String(days) });
    ids.forEach((id) => params.append("ids", String(id)));
    return request<DoctorOpenings[]>(`/doctors/openings?${params}`);
  },
  myVisits: () => visits("/appointments"),
  clinicVisits: () => visits("/appointments/admin/all"),
  appointmentEvents: (id: number) => request<AppointmentEvent[]>(`/appointments/${id}/events`),
  book: (doctor_id: number, starts_at: string, reason: string, idempotencyKey?: string) =>
    request<Appointment>("/appointments", json("POST", { doctor_id, starts_at, reason }, idempotencyKey ? { "Idempotency-Key": idempotencyKey } : undefined)),
  cancel: (id: number) => request<Appointment>(`/appointments/${id}/cancel`, json("POST")),
  reschedule: (id: number, doctor_id: number, starts_at: string, reason: string, idempotencyKey?: string) =>
    request<Appointment>(`/appointments/${id}/reschedule`, json("POST", { doctor_id, starts_at, reason }, idempotencyKey ? { "Idempotency-Key": idempotencyKey } : undefined)),
  updateAppointment: (id: number, status: string) => request<{ status: string }>(`/doctor/appointments/${id}`, json("PATCH", { status })),
  updateAdminAppointment: (id: number, status: string) => request<Appointment>(`/appointments/admin/${id}`, json("PATCH", { status })),
  saveAvailability: (rules: { weekday: number; start_time: string; end_time: string }[]) => request<void>("/doctor/availability", json("PUT", rules)),
  availability: () => request<{ weekday: number; start_time: string; end_time: string }[]>("/doctor/availability"),
  addTimeOff: (starts_at: string, ends_at: string, reason: string) => request<{ id: number; overlapping_visits: number }>("/doctor/time-off", json("POST", { starts_at, ends_at, reason })),
  timeOff: () => request<TimeOff[]>("/doctor/time-off"),
  deleteTimeOff: (id: number) => request<void>(`/doctor/time-off/${id}`, json("DELETE")),
  createSpecialty: (name: string, description: string) => request<Specialty>("/admin/specialties", json("POST", { name, description })),
  createDoctor: (values: { email: string; full_name: string; password: string; specialty_id: number; bio: string; consultation_minutes: number; availability_rules: { weekday: number; start_time: string; end_time: string }[] }) => request<{ id: number; user_id: number }>("/admin/doctors", json("POST", values)),
  deactivateDoctor: (id: number) => request<void>(`/admin/doctors/${id}`, json("DELETE")),
  doctorAvailability: (id: number) => request<{ weekday: number; start_time: string; end_time: string }[]>(`/admin/doctors/${id}/availability`),
  updateDoctorAvailability: (id: number, rules: { weekday: number; start_time: string; end_time: string }[]) => request<void>(`/admin/doctors/${id}/availability`, json("PUT", rules)),
  assistantChat: (messages: AssistantTurn[], pending: string | null) => request<AssistantReply>("/assistant/chat", json("POST", { messages, pending })),
  assistantSlot: (doctor_id: number, starts_at: string) => request<AssistantReply>("/assistant/slot", json("POST", { doctor_id, starts_at })),
  assistantConfirm: (proposal: string) => request<Pick<DoneCard, "action" | "visit">>("/assistant/confirm", json("POST", { proposal })),
  assistantCall: () => request<{ token: string; max_seconds: number }>("/assistant/call", json("POST")),
  assistantTool: (name: string, args: Record<string, unknown>, pending: string | null) =>
    request<AssistantToolReply>("/assistant/tool", json("POST", { name, args, pending })),
  deleteSpecialty: (id: number) => request<void>(`/admin/specialties/${id}`, json("DELETE")),
};