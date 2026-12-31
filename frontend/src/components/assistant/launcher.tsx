"use client";

import dynamic from "next/dynamic";
import { useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { MessageCircle, Phone } from "lucide-react";

// The panel, call engine and cards load only once someone opens the assistant.
const loadPanel = () => import("@/components/assistant/panel").then((module) => module.AssistantPanel);
const AssistantPanel = dynamic(loadPanel, { ssr: false });

/** Staff workspaces and the sign-in pages don't need it. */
const HIDDEN = /^\/(doctor|admin|login|register|dashboard)(\/|$)/;

export function AssistantLauncher() {
  const pathname = usePathname();
  const [open, setOpen] = useState<"chat" | "call" | null>(null);
  const chatRef = useRef<HTMLButtonElement>(null);

  if (HIDDEN.test(pathname)) return null;
  return (
    <>
      {/* Stays mounted once opened, so the conversation is still there after closing the panel. */}
      <AssistantMount open={open} onClose={() => { setOpen(null); requestAnimationFrame(() => chatRef.current?.focus()); }} />
      <div
        hidden={open !== null}
        className="assistant-launcher fixed bottom-4 right-4 z-40 flex overflow-hidden rounded-full bg-primary text-white shadow-[0_10px_30px_-8px_rgb(1_58_101/0.55)] sm:bottom-6 sm:right-6 [&[hidden]]:hidden"
      >
        <button
          ref={chatRef}
          type="button"
          onPointerEnter={() => void loadPanel()}
          onClick={() => setOpen("chat")}
          className="flex h-14 cursor-pointer items-center gap-2.5 pl-5 pr-4 text-[15px] font-semibold transition-colors duration-300 hover:bg-[#00111e] focus-visible:bg-[#00111e] focus-visible:outline-none"
        >
          <MessageCircle size={19} aria-hidden="true" />
          Book by chat
        </button>
        <button
          type="button"
          aria-label="Talk to the assistant"
          title="Talk to the assistant"
          onPointerEnter={() => void loadPanel()}
          onClick={() => setOpen("call")}
          className="grid h-14 w-14 cursor-pointer place-items-center bg-[#4bbedd] text-[#00111e] transition-colors duration-300 hover:bg-white focus-visible:bg-white focus-visible:outline-none"
        >
          <Phone size={19} aria-hidden="true" />
        </button>
      </div>
    </>
  );
}

function AssistantMount({ open, onClose }: { open: "chat" | "call" | null; onClose: () => void }) {
  const [opened, setOpened] = useState(false);
  if (open && !opened) setOpened(true);
  return opened ? <AssistantPanel open={open} onClose={onClose} /> : null;
}
