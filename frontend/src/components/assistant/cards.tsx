"use client";

import Link from "next/link";
import { useState } from "react";
import { CalendarPlus } from "lucide-react";
import { api, errorMessage, isUnauthenticated } from "@/lib/api";
import { addToCalendar } from "@/lib/calendar";
import { clinicDayOf, formatDateTime, formatLongDay, formatMediumDay, formatTime, statusLabel } from "@/lib/format";
import type { Appointment, AssistantCard, DoneCard, OpeningsCard, ProposalCard, User } from "@/lib/types";
import { AssistantSignIn } from "@/components/assistant/sign-in";
import { Button } from "@/components/ui/button";

export interface CardActions {
  viewer: User | null | undefined;
  /** The only proposal that can still be confirmed; older ones were replaced or finished. */
  activeProposal: string | null;
  busy: boolean;
  onSay: (text: string) => void;
  onPick: (doctorId: number, doctorName: string, startsAt: string) => void;
  onSignedIn: () => void;
  onDone: (card: DoneCard) => void;
  onDismiss: () => void;
}

export function AssistantCardView({ card, ...actions }: { card: AssistantCard } & CardActions) {
  if (card.type === "openings") return <Openings card={card} {...actions} />;
  if (card.type === "proposal") return <Proposal card={card} {...actions} />;
  if (card.type === "done") return <Done card={card} />;
  if (card.type === "visits") return <Visits visits={card.visits} {...actions} />;
  if (card.type === "emergency") return <Emergency />;
  return actions.viewer === null ? (
    <AssistantSignIn
      onDone={() => {
        actions.onSignedIn();
        // They signed in to see something, so pick up where the question was left.
        actions.onSay("I've signed in now");
      }}
    />
  ) : null;
}

function Openings({ card, busy, onPick }: { card: OpeningsCard } & CardActions) {
  return (
    <div className="space-y-2">
      {card.doctors.map((doctor) => {
        // One particular day shows more of its times than a list of several days.
        const shown = doctor.days.length === 1 ? 12 : 6;
        const more = doctor.days.some((day) => day.slots.length > shown);
        return (
          <section key={doctor.doctor_id} className="rounded-2xl bg-white p-4">
            <h3 className="text-[17px] font-semibold leading-tight tracking-[-0.02em]">{doctor.doctor_name}</h3>
            <p className="text-sm font-medium text-accent">{doctor.specialty_name}</p>
            {doctor.days.map((day) => (
              <div key={day.day} className="mt-3" role="group" aria-label={`${doctor.doctor_name}, ${formatLongDay(day.day)}`}>
                <p className="text-sm font-medium">{formatMediumDay(day.day)}</p>
                <div className="mt-1.5 grid grid-cols-3 gap-1.5">
                  {day.slots.slice(0, shown).map((slot, index) => (
                    <button
                      key={slot}
                      type="button"
                      disabled={busy}
                      onClick={() => onPick(doctor.doctor_id, doctor.doctor_name, slot)}
                      style={{ "--d": `${index * 22}ms` } as React.CSSProperties}
                      className="board-slot min-h-11 cursor-pointer rounded-xl bg-[#cfe1ef] px-1 text-sm font-semibold tabular-nums text-primary hover:bg-[#b6d0e4] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 disabled:cursor-default disabled:opacity-60"
                    >
                      {formatTime(slot)}
                    </button>
                  ))}
                </div>
              </div>
            ))}
            {more && (
              <Link href={`/doctors/${doctor.doctor_id}`} className="mt-2 inline-flex min-h-9 items-center text-sm font-semibold text-primary hover:underline">
                See all times
              </Link>
            )}
          </section>
        );
      })}
    </div>
  );
}

const PROPOSAL = {
  book: { confirm: "Request appointment", busy: "Requesting…", dismiss: "Not this one" },
  reschedule: { confirm: "Move visit", busy: "Moving…", dismiss: "Keep the old time" },
  cancel: { confirm: "Cancel visit", busy: "Cancelling…", dismiss: "Keep visit" },
};

function Proposal({ card, viewer, activeProposal, busy, onSignedIn, onDone, onDismiss }: { card: ProposalCard } & CardActions) {
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const copy = PROPOSAL[card.action];
  const active = card.token === activeProposal;

  async function confirm() {
    setSending(true);
    setError("");
    try {
      const done = await api.assistantConfirm(card.token);
      onDone({ type: "done", ...done });
    } catch (reason) {
      setError(isUnauthenticated(reason) ? "Your session ended. Sign in again to continue." : errorMessage(reason, "That didn't go through. Please try again."));
      setSending(false);
    }
  }

  return (
    <div className={`rounded-2xl p-4 ${active ? "ticket-in bg-[#4bbedd] text-[#00111e]" : "bg-[#dce9f4] text-muted-foreground"}`}>
      {card.previous_starts_at && <p className="text-sm font-medium line-through">{formatDateTime(card.previous_starts_at)}</p>}
      <p className="text-3xl font-semibold tabular-nums leading-none tracking-[-0.05em]">{formatTime(card.starts_at)}</p>
      <p className="mt-1.5 text-[15px] font-medium">{formatLongDay(clinicDayOf(card.starts_at))}</p>
      <p className="text-[15px]">
        {card.doctor_name}, {card.specialty_name}
      </p>
      {error && (
        <p role="alert" className="mt-3 rounded-xl bg-red-50 px-3 py-2 text-sm font-medium text-red-800">
          {error}
        </p>
      )}
      {active && viewer === null && (
        <div className="mt-4">
          <AssistantSignIn onDone={onSignedIn} />
        </div>
      )}
      {active && viewer?.role === "patient" && (
        <div className="mt-4 flex flex-wrap gap-2">
          <Button variant={card.action === "cancel" ? "danger" : "default"} disabled={sending || busy} onClick={() => void confirm()}>
            {sending ? copy.busy : copy.confirm}
          </Button>
          <Button variant="ghost" className="text-[#00111e] hover:bg-white/40" disabled={sending || busy} onClick={onDismiss}>
            {copy.dismiss}
          </Button>
        </div>
      )}
    </div>
  );
}

const DONE = { book: "Your slot is held", reschedule: "Your visit has moved", cancel: "Your visit is cancelled" };

function Done({ card }: { card: DoneCard }) {
  const { visit, action } = card;
  return (
    <div className="ticket-in rounded-2xl bg-primary p-4 text-white">
      <div className="flex items-center gap-3">
        <svg width="36" height="36" viewBox="0 0 72 72" fill="none" aria-hidden="true" className="shrink-0">
          <rect width="72" height="72" rx="20" fill="#4bbedd" />
          <path className="check-draw" pathLength={1} d="M21 37.5 31.5 48 52 25.5" stroke="#00111e" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        <h3 className="text-lg font-semibold leading-tight tracking-[-0.02em]">{DONE[action]}</h3>
      </div>
      <p className={`mt-3 text-[15px] ${action === "cancel" ? "line-through" : ""}`}>
        {formatLongDay(clinicDayOf(visit.starts_at))}, {formatTime(visit.starts_at)}
        <br />
        {visit.doctor_name}
      </p>
      {action !== "cancel" && (
        <>
          <p className="mt-2 text-sm text-[#cfe1ef]">The doctor still has to confirm it.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button variant="light" size="sm" className="h-10" onClick={() => addToCalendar(visit, visit.doctor_name ?? "your doctor")}>
              <CalendarPlus size={16} aria-hidden="true" />
              Add to calendar
            </Button>
            <Button asChild variant="ghost" size="sm" className="h-10 text-white hover:bg-white/10 hover:text-white">
              <Link href="/appointments">My appointments</Link>
            </Button>
          </div>
        </>
      )}
    </div>
  );
}

function Visits({ visits, busy, onSay }: { visits: Appointment[] } & CardActions) {
  return (
    <ul className="space-y-2">
      {visits.map((visit) => {
        const label = `my visit with ${visit.doctor_name} on ${formatDateTime(visit.starts_at)}`;
        return (
          <li key={visit.id} className="rounded-2xl bg-white p-4">
            <p className="text-[17px] font-semibold tabular-nums tracking-[-0.02em]">{formatDateTime(visit.starts_at)}</p>
            <p className="text-sm">
              {visit.doctor_name}, {statusLabel(visit.status).toLowerCase()}
            </p>
            <div className="mt-2 flex gap-2">
              <Button variant="secondary" size="sm" className="h-10" disabled={busy} onClick={() => onSay(`Move ${label}`)}>
                Move
              </Button>
              <Button variant="destructive" size="sm" className="h-10" disabled={busy} onClick={() => onSay(`Cancel ${label}`)}>
                Cancel
              </Button>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function Emergency() {
  return (
    <div role="alert" className="rounded-2xl bg-[#ff9d92] p-4 text-[#00111e]">
      <h3 className="text-lg font-semibold tracking-[-0.02em]">Is it an emergency?</h3>
      <p className="mt-1 text-[15px] leading-relaxed">
        Don&apos;t wait for a slot. For severe chest pain, trouble breathing or heavy bleeding, go to the nearest emergency department now.
      </p>
    </div>
  );
}
