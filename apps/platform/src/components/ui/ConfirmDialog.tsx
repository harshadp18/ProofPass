"use client";

import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { Button } from "./Button";
import { Field } from "./Field";

export interface ConfirmDialogProps {
  open: boolean;
  eyebrow?: string;
  title: string;
  description: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  confirmWord?: string;
  variant?: "danger" | "primary";
  loading?: boolean;
  extraFields?: ReactNode;
  onConfirm: () => void;
  onCancel: () => void;
}

/**
 * Native <dialog> confirmation modal. Never uses window.confirm/alert.
 * When confirmWord is provided, Confirm stays disabled until exact match.
 */
export function ConfirmDialog({
  open,
  eyebrow = "Confirm",
  title,
  description,
  confirmLabel,
  cancelLabel = "Cancel",
  confirmWord,
  variant = "danger",
  loading = false,
  extraFields,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const [typed, setTyped] = useState("");

  useEffect(() => {
    const el = dialogRef.current;
    if (!el) return;

    if (open) {
      setTyped("");
      if (!el.open) el.showModal();
    } else if (el.open) {
      el.close();
    }
  }, [open]);

  const canConfirm = confirmWord ? typed === confirmWord : true;

  return (
    <dialog
      ref={dialogRef}
      onCancel={(e) => {
        e.preventDefault();
        onCancel();
      }}
      onClick={(e) => {
        if (e.target === dialogRef.current) onCancel();
      }}
      className="m-auto w-[min(calc(100%-32px),440px)] rounded-[16px] border border-line/15 bg-card p-6 text-ink shadow-[0_24px_64px_rgb(26_26_26/0.22)] backdrop:bg-ink/45 backdrop:backdrop-blur-[2px] enter-soft"
    >
      <div className="flex flex-col gap-4">
        <div>
          <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">
            {eyebrow}
          </p>
          <h2 className="mt-1 font-display text-[22px] font-bold leading-[28px] tracking-[-0.015em] text-ink">
            {title}
          </h2>
          <div className="mt-2 text-[14px] leading-[21px] text-muted">{description}</div>
        </div>

        {extraFields}

        {confirmWord && (
          <Field
            label={`Type ${confirmWord} to confirm`}
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            autoComplete="off"
            spellCheck={false}
            placeholder={confirmWord}
          />
        )}

        <div className="mt-1 flex items-center justify-end gap-2">
          <Button variant="secondary" onClick={onCancel} disabled={loading}>
            {cancelLabel}
          </Button>
          <Button
            variant={variant}
            disabled={!canConfirm}
            loading={loading}
            onClick={onConfirm}
          >
            {confirmLabel}
          </Button>
        </div>
      </div>
    </dialog>
  );
}
