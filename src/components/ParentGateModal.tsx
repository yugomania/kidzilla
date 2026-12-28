"use client";

import React, { useEffect, useRef, useState } from "react";
import { useModalFocus } from "@/components/accessibility/useModalFocus";
import { Button, Card, FeedbackBanner } from "@/components/design";
import { CloseIcon, LockIcon, RefreshIcon } from "@/components/icons";
import {
  generateParentGateChallenge,
  verifyParentGateResponse,
  type ParentGateChallenge,
} from "@/modules/identity";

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
  const [challenge, setChallenge] = useState<ParentGateChallenge | null>(null);
  const [userAnswer, setUserAnswer] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const pending = useRef(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const { dialogRef, onDialogKeyDown } = useModalFocus({
    open: isOpen && Boolean(challenge), onClose: onCancel,
    busy: isSubmitting, initialFocusSelector: "#parent-gate-answer",
  });

  const refreshChallenge = () => {
    setChallenge(generateParentGateChallenge());
    setUserAnswer("");
    setErrorMsg("");
  };

  useEffect(() => {
    if (isOpen) {
      refreshChallenge();
    }
  }, [isOpen]);

  if (!isOpen || !challenge) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pending.current) return;
    if (!verifyParentGateResponse(userAnswer, challenge.answer)) {
      setChallenge(generateParentGateChallenge());
      setUserAnswer("");
      setErrorMsg("That answer did not match. Try the new question above.");
      return;
    }

    if (previewOnly) {
      onSuccess();
      return;
    }

    pending.current = true;
    setIsSubmitting(true);
    try {
      const response = await fetch("/api/family/exit-child-mode", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: challenge.question, answer: userAnswer }),
      });
      const payload = (await response.json().catch(() => null)) as { unlocked?: boolean } | null;
      if (!response.ok || payload?.unlocked !== true) {
        setErrorMsg("We could not unlock Parent Mode. Please try again.");
        return;
      }
      onSuccess();
    } catch {
      setErrorMsg("Please check your connection and try unlocking again.");
    } finally {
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
          To leave Child Mode, solve this question to confirm a grown-up is here:
        </p>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="p-4 bg-sun-tint border-2 border-ink rounded-sm text-center space-y-2">
            <span className="block font-heading text-h1 text-ink">{challenge.question}</span>
            <Button
              type="button"
              variant="quiet"
              onClick={refreshChallenge}
              disabled={isSubmitting}
              icon={<RefreshIcon size={18} />}
              className="min-h-[48px]"
            >
              New Question
            </Button>
          </div>

          <div>
            <label htmlFor="parent-gate-answer" className="sr-only">
              Your numeric answer
            </label>
            <input
              id="parent-gate-answer"
              type="number"
              inputMode="numeric"
              disabled={isSubmitting}
            value={userAnswer}
              onChange={(e) => {
                setUserAnswer(e.target.value);
                setErrorMsg("");
              }}
              placeholder="Enter answer"
                className="w-full text-center font-body text-math text-ink py-3 px-4 bg-cream border-2 border-ink rounded-sm min-h-[56px] focus-ring"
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
              disabled={isSubmitting || !userAnswer.trim()}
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
