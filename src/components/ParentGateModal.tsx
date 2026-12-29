"use client";

import React, { useEffect, useRef, useState } from "react";
import { useModalFocus } from "@/components/accessibility/useModalFocus";
import { Button, Card, FeedbackBanner } from "@/components/design";
import { CloseIcon, LockIcon } from "@/components/icons";
import { MAX_PASSWORD_LENGTH } from "@/modules/identity";

interface ParentGateModalProps {
  isOpen: boolean;
  onSuccess: () => void;
  onCancel: () => void;
  title?: string;
  /** Synthetic development previews must never unlock a real session. */
  previewOnly?: boolean;
}

export default function ParentGateModal({
  isOpen,
  onSuccess,
  onCancel,
  title = "Grown-Ups Only",
  previewOnly = false,
}: ParentGateModalProps) {
  const [password, setPassword] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const pending = useRef(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const { dialogRef, onDialogKeyDown } = useModalFocus({
    open: isOpen, onClose: onCancel,
    busy: isSubmitting, initialFocusSelector: "#parent-gate-answer",
  });

  useEffect(() => {
    setPassword("");
    setErrorMsg("");
  }, [isOpen]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pending.current || !password.length) return;

    if (previewOnly) {
      // A public synthetic fixture, not a real credential. Never call an API.
      const matches = password === "preview-demo";
      setPassword("");
      if (matches) onSuccess();
      else setErrorMsg("That preview password did not match. Try preview-demo.");
      return;
    }

    pending.current = true;
    setIsSubmitting(true);
    try {
      const response = await fetch("/api/family/exit-child-mode", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      const payload = (await response.json().catch(() => null)) as { unlocked?: boolean; code?: string } | null;
      if (!response.ok || payload?.unlocked !== true) {
        setErrorMsg(payload?.code === "INVALID_PASSWORD"
          ? "That password did not match. Please try again."
          : payload?.code === "RATE_LIMITED"
            ? "Too many attempts. Wait a few minutes before trying again."
            : "We could not unlock Parent Mode. Please try again.");
        return;
      }
      onSuccess();
    } catch {
      setErrorMsg("Please check your connection and try unlocking again.");
    } finally {
      setPassword("");
      pending.current = false;
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-ink/60"
      ref={dialogRef}
      onKeyDown={onDialogKeyDown}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-labelledby="parent-gate-title"
      aria-busy={isSubmitting}
    >
      <Card variant="paper" isParentMode className="w-full max-w-md max-h-[92vh] overflow-y-auto space-y-4">
        <div className="flex items-center justify-between pb-3 border-b-2 border-ink/20">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-sm bg-sun-tint border-2 border-ink flex items-center justify-center shrink-0">
              <LockIcon size={22} className="text-ink" />
            </div>
            <h2 id="parent-gate-title" className="font-heading text-h2 text-ink">
              {title}
            </h2>
          </div>

          <Button
            type="button"
            variant="quiet"
            onClick={onCancel}
            disabled={isSubmitting}
            aria-label="Close parent gate"
            className="min-h-[48px] px-3"
          >
            <CloseIcon size={22} className="text-ink" />
          </Button>
        </div>

        <p className="font-body text-body text-ink-soft">
          {previewOnly
            ? "Development preview: use preview-demo, never your real password. No live session is changed."
            : "A grown-up needs to enter their own account password to leave Child Mode."}
        </p>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="parent-gate-answer" className="block font-body text-body font-bold text-ink mb-2">
              {previewOnly ? "Preview password" : "Parent account password"}
            </label>
            <input
              id="parent-gate-answer"
              type="password"
              autoComplete="off"
              maxLength={MAX_PASSWORD_LENGTH}
              disabled={isSubmitting}
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                setErrorMsg("");
              }}
              placeholder={previewOnly ? "Enter preview password" : "Enter your password"}
              className="w-full font-body text-body text-ink py-3 px-4 bg-cream border-2 border-ink rounded-sm min-h-[56px] focus-ring"
            />
          </div>

          {errorMsg && <FeedbackBanner variant="try_again" message={errorMsg} />}

          <div className="flex gap-3">
            <Button type="button" variant="secondary" onClick={onCancel} disabled={isSubmitting} className="flex-1">
              Stay in Child Mode
            </Button>
            <Button
              type="submit"
              variant="primary"
              disabled={isSubmitting || !password.length}
              className="flex-1"
            >
              {isSubmitting ? "Checking..." : "Unlock"}
            </Button>
          </div>
        </form>
      </Card>
    </div>
  );
}
