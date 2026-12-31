"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { ArrowUp, Mic, MicOff, Phone, PhoneOff, X } from "lucide-react";
import { api, errorMessage } from "@/lib/api";
import { emitAppEvent, onAppEvent } from "@/lib/events";
import { formatDateTime } from "@/lib/format";
import type { AssistantCard, AssistantTurn, DoneCard, User } from "@/lib/types";
import { VoiceCall, type ToolCall } from "@/lib/voice-call";
import { cn } from "@/lib/utils";
import { AssistantCardView } from "@/components/assistant/cards";
import { CareSlotMark } from "@/components/site-header";

type Message = AssistantTurn & { id: number; cards?: AssistantCard[]; failed?: boolean };
type CallState = { status: "idle" | "connecting" } | { status: "live"; endsAt: number };

const GREETING = "Tell me what you need help with, or when you're free. You can write in English or Urdu.";
const PROMPTS = ["My knee hurts, any time this week?", "A skin doctor tomorrow", "Show my visits", "بچے کے لیے ڈاکٹر چاہیے"];
/** The API accepts 24 turns; older ones no longer matter to a booking. */
const HISTORY = 20;
const DONE_NOTE = { book: "requested, the doctor still has to confirm", reschedule: "moved, the doctor still has to confirm", cancel: "cancelled" };

export function AssistantPanel({ open, onClose }: { open: "chat" | "call" | null; onClose: () => void }) {
  const pathname = usePathname();
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState("");
  const [thinking, setThinking] = useState(false);
  const [viewer, setViewer] = useState<User | null | undefined>(undefined);
  const [activeProposal, setActiveProposal] = useState<string | null>(null);
  const [call, setCall] = useState<CallState>({ status: "idle" });
  const [callProblem, setCallProblem] = useState("");
  const [muted, setMuted] = useState(false);

  const nextId = useRef(1);
  const messagesRef = useRef<Message[]>([]);
  /** The proposal a typed or spoken "yes" would confirm: only the one the patient was just asked about. */
  const pendingRef = useRef<string | null>(null);
  /** On a call, a "yes" only counts once the agent finished asking and the caller then spoke. */
  const spokenYes = useRef<"asking" | "asked" | "answered">("asking");
  const callRef = useRef<VoiceCall | null>(null);
  const streaming = useRef<{ user: number | null; assistant: number | null }>({ user: null, assistant: null });
  const logRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const busyRef = useRef(false);

  const update = useCallback((change: (current: Message[]) => Message[]) => {
    messagesRef.current = change(messagesRef.current);
    setMessages(messagesRef.current);
  }, []);
  const add = useCallback(
    (message: Omit<Message, "id">) => {
      const id = nextId.current++;
      update((current) => [...current, { ...message, id }]);
      return id;
    },
    [update],
  );

  const checkViewer = useCallback(() => {
    api
      .session()
      .then(setViewer)
      .catch(() => setViewer((current) => current ?? null));
  }, []);

  useEffect(() => {
    if (!open) return;
    checkViewer();
    return onAppEvent("session", checkViewer);
  }, [open, pathname, checkViewer]);

  const onCall = call.status !== "idle";

  // Follow the conversation as it grows, including cards that change height, but keep the start of a long answer in view.
  useEffect(() => {
    const log = logRef.current;
    if (!open || !log?.firstElementChild) return;
    const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const follow = () => {
      const asked = [...log.querySelectorAll<HTMLElement>("[data-from=user]")].at(-1);
      const bottom = log.scrollHeight - log.clientHeight;
      const top = asked && !onCall ? asked.getBoundingClientRect().top - log.getBoundingClientRect().top + log.scrollTop - 12 : bottom;
      log.scrollTo({ top: Math.min(top, bottom), behavior: smooth ? "smooth" : "auto" });
    };
    const observer = new ResizeObserver(follow);
    observer.observe(log.firstElementChild);
    return () => observer.disconnect();
  }, [open, onCall]);

  // On phones the panel covers the page, so the page behind must not scroll.
  useEffect(() => {
    if (!open || !window.matchMedia("(max-width: 639px)").matches) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [open]);

  const remember = useCallback((pending: string | null) => {
    pendingRef.current = pending;
    spokenYes.current = "asking";
    if (pending) setActiveProposal(pending);
  }, []);

  /** Work the assistant finished: retire the proposal and refresh whatever page is behind the panel. */
  const settle = useCallback(() => {
    pendingRef.current = null;
    setActiveProposal(null);
    emitAppEvent("visits");
  }, []);

  /* ---------- chat ---------- */

  const send = useCallback(
    async (text: string) => {
      const said = text.trim();
      if (!said || busyRef.current) return;
      if (callRef.current) {
        add({ role: "user", text: said });
        callRef.current.tell(`The caller typed: ${said}`);
        spokenYes.current = spokenYes.current === "asked" ? "answered" : spokenYes.current;
        return;
      }
      busyRef.current = true;
      setThinking(true);
      const sentId = add({ role: "user", text: said });
      const history = messagesRef.current
        .filter((message) => !message.failed && (message.text || message.note))
        .slice(-HISTORY)
        .map(({ role, text: words, note }) => ({ role, text: words, note: note ?? "" }));
      try {
        const reply = await api.assistantChat(history, pendingRef.current);
        remember(reply.pending);
        add({ role: "assistant", text: reply.text, note: reply.note, cards: reply.cards });
        if (reply.cards.some((card) => card.type === "done")) settle();
      } catch (reason) {
        // Keep the failed turn on screen but out of the history, so the next message starts clean.
        update((current) => current.map((message) => (message.id === sentId ? { ...message, failed: true } : message)));
        add({ role: "assistant", text: errorMessage(reason, "The assistant couldn't answer. Please try again."), failed: true });
      } finally {
        busyRef.current = false;
        setThinking(false);
      }
    },
    [add, remember, settle, update],
  );

  const pick = useCallback(
    async (doctorId: number, doctorName: string, startsAt: string) => {
      if (busyRef.current) return;
      busyRef.current = true;
      setThinking(true);
      const when = formatDateTime(startsAt);
      add({ role: "user", text: `${doctorName}, ${when}` });
      try {
        const reply = await api.assistantSlot(doctorId, startsAt);
        remember(reply.pending);
        const text = viewer ? "Is this right? Confirm below and I'll send the request." : "Good choice. Sign in below, then confirm it.";
        add({ role: "assistant", text, note: reply.note, cards: reply.cards });
        callRef.current?.tell(`The caller picked ${doctorName}, ${when} on screen. It is prepared. Read it back and ask them to confirm.`);
      } catch (reason) {
        add({ role: "assistant", text: errorMessage(reason, "That time couldn't be held. Please pick another.") });
      } finally {
        busyRef.current = false;
        setThinking(false);
      }
    },
    [add, remember, viewer],
  );

  const confirmed = useCallback(
    (card: DoneCard) => {
      settle();
      const summary = `${card.visit.doctor_name}, ${formatDateTime(card.visit.starts_at)}: ${DONE_NOTE[card.action]}`;
      add({ role: "assistant", text: "", note: `Confirmed on screen. ${summary}`, cards: [card] });
      callRef.current?.tell(`The caller pressed confirm on screen and it worked. ${summary}. Tell them briefly.`);
    },
    [add, settle],
  );

  const dismiss = useCallback(() => {
    pendingRef.current = null;
    setActiveProposal(null);
    add({ role: "assistant", text: "Nothing was changed. What would you like to do instead?" });
    callRef.current?.tell("The caller turned this down on screen. Nothing was changed. Ask what they would like instead.");
  }, [add]);

  const signedIn = useCallback(() => {
    emitAppEvent("session");
    callRef.current?.tell("The caller has now signed in on screen. If a booking is waiting, ask them to confirm it.");
  }, []);

  /* ---------- call ---------- */

  const caption = useCallback(
    (role: "user" | "assistant", text: string) => {
      const id = streaming.current[role];
      if (id === null) streaming.current[role] = add({ role, text: text.trimStart() });
      else update((current) => current.map((message) => (message.id === id ? { ...message, text: message.text + text } : message)));
    },
    [add, update],
  );

  const runTool = useCallback(
    async (tool: ToolCall) => {
      const confirming = tool.name === "confirm";
      const agreed = confirming && spokenYes.current === "answered" ? pendingRef.current : null;
      const reply = await api.assistantTool(tool.name, tool.args, agreed);
      if (reply.pending) remember(reply.pending);
      if (reply.cards.length) {
        add({ role: "assistant", text: "", note: JSON.stringify(reply.result).slice(0, 6000), cards: reply.cards });
        // What the agent says next belongs under the card.
        streaming.current.assistant = null;
      }
      if (reply.cards.some((card) => card.type === "done")) settle();
      return reply.result;
    },
    [add, remember, settle],
  );

  const startCall = useCallback(() => {
    if (callRef.current) return;
    setCallProblem("");
    setMuted(false);
    setCall({ status: "connecting" });
    streaming.current = { user: null, assistant: null };
    const next = new VoiceCall({
      onLive: (seconds) => setCall({ status: "live", endsAt: Date.now() + seconds * 1000 }),
      onEnd: (problem) => {
        callRef.current = null;
        pendingRef.current = null;
        streaming.current = { user: null, assistant: null };
        setCall({ status: "idle" });
        setCallProblem(problem ?? "");
      },
      onCallerText: (text) => {
        streaming.current.assistant = null;
        if (spokenYes.current === "asked") spokenYes.current = "answered";
        caption("user", text);
      },
      onAgentText: (text) => {
        streaming.current.user = null;
        caption("assistant", text);
      },
      onAgentTurnEnd: () => {
        streaming.current.assistant = null;
        if (pendingRef.current && spokenYes.current === "asking") spokenYes.current = "asked";
      },
      onTool: runTool,
    });
    callRef.current = next;
    void next.start();
  }, [caption, runTool]);

  const endCall = useCallback(() => callRef.current?.end(), []);

  useEffect(() => {
    if (open === "call") startCall();
    // Focusing the field on a phone would throw the keyboard over the conversation.
    if (open === "chat") (window.matchMedia("(min-width: 640px)").matches ? inputRef : logRef).current?.focus();
    // Closing the panel hangs up: a live microphone must never be out of sight.
    if (open === null) endCall();
  }, [open, startCall, endCall]);
  useEffect(() => endCall, [endCall]);

  if (!open) return null;
  return (
    <section
      role="dialog"
      aria-label="CareSlot booking assistant"
      onKeyDown={(event) => {
        if (event.key === "Escape" && !onCall) onClose();
      }}
      className="assistant-panel fixed inset-0 z-50 flex h-[100dvh] flex-col overflow-hidden bg-[#e6eff7] text-foreground sm:inset-auto sm:bottom-6 sm:right-6 sm:h-[min(46rem,calc(100dvh-6.5rem))] sm:w-[25.5rem] sm:rounded-3xl sm:shadow-[0_24px_70px_-18px_rgb(0_17_30/0.5)]"
    >
      <header className="shrink-0 bg-primary text-white">
        <div className="flex items-center gap-3 py-3 pl-4 pr-3">
          <CareSlotMark />
          <h2 className="mr-auto text-[17px] font-semibold leading-tight tracking-[-0.02em]">AI assistant</h2>
          {!onCall && (
            <button
              type="button"
              onClick={startCall}
              disabled={thinking}
              className="flex h-11 shrink-0 cursor-pointer items-center gap-2 whitespace-nowrap rounded-full bg-[#4bbedd] px-4 text-sm font-semibold text-[#00111e] transition-colors hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white disabled:opacity-50"
            >
              <Phone size={16} aria-hidden="true" />
              Talk to us
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label={onCall ? "End call and close" : "Close assistant"}
            className="grid size-11 cursor-pointer place-items-center rounded-full transition-colors hover:bg-white/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            <X size={20} aria-hidden="true" />
          </button>
        </div>
        {onCall && (
          <CallBar
            state={call}
            level={() => callRef.current?.level() ?? 0}
            muted={muted}
            onMute={() => {
              callRef.current?.setMuted(!muted);
              setMuted(!muted);
            }}
            onEnd={endCall}
          />
        )}
      </header>

      {/* During a call the voice already says it, so captions are not announced a second time. */}
      <div ref={logRef} role="log" aria-live={onCall ? "off" : "polite"} tabIndex={0} aria-label="Conversation" className="min-h-0 flex-1 overflow-y-auto overscroll-contain outline-none">
        <div className="space-y-3 p-4">
        <Bubble role="assistant">{GREETING}</Bubble>
        {messages.length === 0 && !onCall && (
          <div className="flex flex-wrap gap-2">
            {PROMPTS.map((prompt) => (
              <button
                key={prompt}
                type="button"
                dir="auto"
                onClick={() => void send(prompt)}
                className="min-h-11 cursor-pointer rounded-full bg-[#cfe1ef] px-4 text-left text-sm font-semibold text-primary transition-colors hover:bg-[#b6d0e4] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                {prompt}
              </button>
            ))}
          </div>
        )}
        {messages.map((message) => (
          <div key={message.id} data-from={message.role} className="space-y-2">
            {message.text && (
              <Bubble role={message.role} failed={message.failed}>
                {message.text}
              </Bubble>
            )}
            {message.cards?.map((card, index) => (
              <AssistantCardView
                key={index}
                card={card}
                viewer={viewer}
                activeProposal={activeProposal}
                busy={thinking}
                onSay={(text) => void send(text)}
                onPick={(id, name, slot) => void pick(id, name, slot)}
                onSignedIn={signedIn}
                onDone={confirmed}
                onDismiss={dismiss}
              />
            ))}
          </div>
        ))}
        {thinking && (
          <p className="assistant-typing flex w-fit gap-1.5 rounded-2xl rounded-bl-md bg-white px-4 py-4" role="status">
            <span className="sr-only">The assistant is answering</span>
            <i aria-hidden="true" />
            <i aria-hidden="true" />
            <i aria-hidden="true" />
          </p>
        )}
        {callProblem && (
          <p role="alert" className="rounded-2xl bg-red-50 px-4 py-3 text-sm font-medium text-red-800">
            {callProblem}
          </p>
        )}
        </div>
      </div>

      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (thinking) return;
          void send(draft);
          setDraft("");
        }}
        className="shrink-0 bg-white p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
      >
        <div className="flex items-end gap-2">
          <label className="min-w-0 flex-1">
            <span className="sr-only">Your message</span>
            <textarea
              ref={inputRef}
              dir="auto"
              rows={1}
              maxLength={1000}
              value={draft}
              placeholder={onCall ? "You can type here too" : "Write your message"}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                  event.preventDefault();
                  event.currentTarget.form?.requestSubmit();
                }
              }}
              className="block max-h-32 min-h-11 w-full resize-none rounded-2xl bg-surface px-4 py-2.5 text-base leading-6 [field-sizing:content] placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            />
          </label>
          <button
            type="submit"
            aria-label="Send message"
            disabled={!draft.trim() || thinking}
            className="grid size-11 shrink-0 cursor-pointer place-items-center rounded-full bg-primary text-white transition-[background-color,opacity,transform] duration-300 ease-expo hover:bg-[#00111e] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 active:scale-95 disabled:cursor-default disabled:opacity-40"
          >
            <ArrowUp size={19} aria-hidden="true" />
          </button>
        </div>
        <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
          For bookings, not medical advice. Google&apos;s AI processes what you write or say. CareSlot doesn&apos;t save the conversation.
        </p>
      </form>
    </section>
  );
}

function Bubble({ role, failed, children }: { role: "user" | "assistant"; failed?: boolean; children: string }) {
  return (
    <p
      dir="auto"
      className={cn(
        "assistant-bubble w-fit max-w-[88%] whitespace-pre-line rounded-2xl px-4 py-2.5 text-[15px] leading-relaxed [overflow-wrap:anywhere]",
        role === "user" ? "ml-auto rounded-br-md bg-primary text-white" : "rounded-bl-md bg-white",
        failed && (role === "user" ? "opacity-60" : "bg-red-50 text-red-800"),
      )}
    >
      {children}
    </p>
  );
}

/** Twelve appointment slots that rise with the voice of whoever is speaking. */
function CallBar({ state, level, muted, onMute, onEnd }: { state: CallState; level: () => number; muted: boolean; onMute: () => void; onEnd: () => void }) {
  const barsRef = useRef<HTMLDivElement>(null);
  const levelRef = useRef(level);
  levelRef.current = level;
  const live = state.status === "live";
  const endsAt = live ? state.endsAt : 0;
  const [left, setLeft] = useState(0);

  useEffect(() => {
    if (!endsAt) return;
    const tick = () => setLeft(Math.max(0, Math.round((endsAt - Date.now()) / 1000)));
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [endsAt]);

  useEffect(() => {
    if (!live) return;
    const history = new Array<number>(12).fill(0);
    let frame = 0;
    let last = 0;
    const draw = (now: number) => {
      frame = requestAnimationFrame(draw);
      if (now - last < 70) return;
      last = now;
      history.push(levelRef.current());
      history.shift();
      const bars = barsRef.current?.children;
      if (bars) history.forEach((value, index) => ((bars[index] as HTMLElement).style.transform = `scaleY(${0.12 + value * 0.88})`));
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [live]);

  return (
    <div className="px-4 pb-4">
      <div ref={barsRef} aria-hidden="true" className={cn("grid h-16 grid-cols-12 items-end gap-1.5", !live && "assistant-connecting")}>
        {Array.from({ length: 12 }, (_, index) => (
          <span key={index} style={{ "--i": index } as React.CSSProperties} className="h-full origin-bottom scale-y-[0.12] rounded-md bg-[#4bbedd] transition-transform duration-100 ease-out" />
        ))}
      </div>
      <div className="mt-4 flex items-center gap-2">
        <p className="mr-auto text-[15px] font-medium" role="status">
          {live ? (muted ? "You're muted" : "Listening") : "Connecting. Allow the microphone if asked."}
          {live && (
            <span className="ml-2 tabular-nums text-[#cfe1ef]" aria-hidden="true">
              {Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")} left
            </span>
          )}
        </p>
        {live && (
          <button
            type="button"
            onClick={onMute}
            aria-pressed={muted}
            aria-label="Mute microphone"
            className={cn(
              "grid size-11 cursor-pointer place-items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white",
              muted ? "bg-white text-primary" : "bg-white/15 hover:bg-white/25",
            )}
          >
            {muted ? <MicOff size={18} aria-hidden="true" /> : <Mic size={18} aria-hidden="true" />}
          </button>
        )}
        <button
          type="button"
          onClick={onEnd}
          className="flex h-11 shrink-0 cursor-pointer items-center gap-2 rounded-full bg-[#ff9d92] px-4 text-sm font-semibold text-[#00111e] transition-colors hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
        >
          <PhoneOff size={16} aria-hidden="true" />
          {live ? "End call" : "Stop"}
        </button>
      </div>
    </div>
  );
}
