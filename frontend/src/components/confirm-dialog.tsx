"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";

type ConfirmOptions = { title: string; body?: string; confirmLabel: string; cancelLabel?: string; destructive?: boolean };
type Pending = ConfirmOptions & { resolve: (ok: boolean) => void };

const ConfirmContext = createContext<(options: ConfirmOptions) => Promise<boolean>>(async () => false);

/** `const confirm = useConfirm(); if (await confirm({...})) doIt();` — a native modal dialog. */
export function useConfirm() {
  return useContext(ConfirmContext);
}

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [pending, setPending] = useState<Pending | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const returnFocus = useRef<HTMLElement | null>(null);

  const confirm = useCallback(
    (options: ConfirmOptions) =>
      new Promise<boolean>((resolve) => {
        returnFocus.current = document.activeElement as HTMLElement | null;
        setPending({ ...options, resolve });
      }),
    [],
  );

  useEffect(() => {
    const dialog = dialogRef.current;
    if (pending && dialog && !dialog.open) dialog.showModal();
  }, [pending]);

  const close = (ok: boolean) => {
    pending?.resolve(ok);
    dialogRef.current?.close();
    setPending(null);
    returnFocus.current?.focus?.();
  };

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      <dialog
        ref={dialogRef}
        aria-labelledby="confirm-title"
        aria-describedby={pending?.body ? "confirm-body" : undefined}
        onCancel={(event) => {
          event.preventDefault();
          close(false);
        }}
        onClick={(event) => {
          if (event.target === event.currentTarget) close(false);
        }}
        className="confirm-dialog w-[min(28rem,calc(100vw-2rem))] rounded-3xl bg-card p-0 text-foreground shadow-2xl backdrop:bg-[#00111e]/45"
      >
        {pending && (
          <div className="p-6 sm:p-7">
            <h2 id="confirm-title" className="text-xl font-bold tracking-tight">
              {pending.title}
            </h2>
            {pending.body && (
              <p id="confirm-body" className="mt-2 text-base text-muted-foreground">
                {pending.body}
              </p>
            )}
            <div className="mt-7 flex flex-col-reverse gap-2.5 sm:flex-row sm:justify-end">
              <Button variant="secondary" autoFocus onClick={() => close(false)}>
                {pending.cancelLabel ?? "Keep it"}
              </Button>
              <Button variant={pending.destructive ? "danger" : "default"} onClick={() => close(true)}>
                {pending.confirmLabel}
              </Button>
            </div>
          </div>
        )}
      </dialog>
    </ConfirmContext.Provider>
  );
}
