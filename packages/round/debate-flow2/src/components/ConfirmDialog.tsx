"use client";

import { useEffect } from "react";
import type { ConfirmDialogState } from "../types";

export interface ConfirmDialogProps {
  dialog: ConfirmDialogState | null;
  onCancel: () => void;
}

export function ConfirmDialog({ dialog, onCancel }: ConfirmDialogProps) {
  useEffect(() => {
    if (!dialog) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onCancel();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [dialog, onCancel]);

  if (!dialog) return null;

  return (
    <div
      className="confirm-overlay no-print"
      onClick={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div
        className="confirm-dialog"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="flow2-confirm-title"
        aria-describedby="flow2-confirm-desc"
      >
        <h2 id="flow2-confirm-title">{dialog.title}</h2>
        <p id="flow2-confirm-desc">{dialog.description}</p>
        <div className="confirm-actions">
          <button type="button" className="btn btn-soft" onClick={onCancel}>
            {dialog.cancelLabel}
          </button>
          <button
            type="button"
            className={`btn ${dialog.danger ? "btn-danger" : "btn-main"}`}
            onClick={() => {
              dialog.onConfirm();
              onCancel();
            }}
          >
            {dialog.confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
