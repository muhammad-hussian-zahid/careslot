export type Role = "patient" | "doctor" | "admin";
export type AppointmentStatus = "pending" | "confirmed" | "completed" | "cancelled" | "no_show";

export interface User {
  id: number;
  email: string;
  full_name: string;
  role: Role;
}

export interface Specialty {
  id: number;
  name: string;
  description: string;
}

export interface Doctor {
  id: number;
  user_id: number;
  full_name: string;
  specialty_id: number;
  specialty_name: string;
  bio: string;
  consultation_minutes: number;
}

export interface Slot {
  starts_at: string;
  ends_at: string;
}

export interface DaySlots {
  day: string;
  slots: Slot[];
}

export interface DoctorOpenings {
  doctor_id: number;
  days: DaySlots[];
}

export interface Appointment {
  id: number;
  doctor_id: number;
  patient_id: number;
  starts_at: string;
  ends_at: string;
  status: AppointmentStatus;
  reason: string;
  doctor_name?: string;
  patient_name?: string;
}

export interface AppointmentEvent {
  id: number;
  appointment_id: number;
  actor_id: number | null;
  actor_role: string;
  event_type: string;
  from_status: string | null;
  to_status: string;
  note: string;
  created_at: string;
}

export interface ApiError {
  error?: { code: string; message: string; details?: { loc?: (string | number)[]; msg?: string }[] };
}

export interface TimeOff {
  id: number;
  starts_at: string;
  ends_at: string;
  reason: string;
}

export interface AssistantTurn {
  role: "user" | "assistant";
  text: string;
  /** What the cards under an assistant message showed, sent back so "the second one" makes sense. */
  note?: string;
}

export interface OpeningsCard {
  type: "openings";
  doctors: { doctor_id: number; doctor_name: string; specialty_name: string; days: { day: string; slots: string[] }[] }[];
}

/** A change the assistant prepared. Nothing happens until the patient confirms `token`. */
export interface ProposalCard {
  type: "proposal";
  action: "book" | "reschedule" | "cancel";
  token: string;
  doctor_name: string;
  specialty_name: string;
  starts_at: string;
  previous_starts_at?: string;
}

export interface DoneCard {
  type: "done";
  action: ProposalCard["action"];
  visit: Appointment;
}

export type AssistantCard = OpeningsCard | ProposalCard | DoneCard | { type: "visits"; visits: Appointment[] } | { type: "emergency" } | { type: "sign_in" };

export interface AssistantReply {
  text: string;
  note: string;
  cards: AssistantCard[];
  pending: string | null;
}

export interface AssistantToolReply {
  result: Record<string, unknown>;
  cards: AssistantCard[];
  pending: string | null;
}
