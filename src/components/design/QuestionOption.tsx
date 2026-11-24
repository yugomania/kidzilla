"use client";

import React from "react";
import { CheckIcon, CurvedArrowIcon } from "@/components/icons";

export type QuestionOptionState = "default" | "selected" | "correct" | "try_again";

export interface QuestionOptionProps {
  label: string;
  index: number;
  state?: QuestionOptionState;
  disabled?: boolean;
  onClick?: () => void;
  className?: string;
}

export function QuestionOption({
  label,
  index,
  state = "default",
  disabled = false,
  onClick,
  className = "",
}: QuestionOptionProps) {
  const letters = ["A", "B", "C", "D", "E", "F"];
  const letterBadge = letters[index] || String(index + 1);

  // Design Spec #8:
  // Large answer button (min 72px tall), text in Andika at least 24px (text-lesson)
  // Text color is always ink (#2B2A4C), never white
  // States: default, selected, correct (leaf), try_again (tangerine, never red)
  const stateStyles: Record<QuestionOptionState, string> = {
    default: "bg-cream text-ink border-3 border-ink shadow-sm hover:bg-sun-tint active:translate-y-[3px] active:shadow-none",
    selected: "bg-sun text-ink border-3 border-ink shadow-md ring-3 ring-sun-tint active:translate-y-[5px] active:shadow-none",
    correct: "bg-leaf text-ink border-3 border-ink shadow-md",
    try_again: "bg-tangerine text-ink border-3 border-ink shadow-md",
  };

  const isResolved = state === "correct" || state === "try_again";

  return (
    <button
      type="button"
      disabled={disabled || isResolved}
      onClick={onClick}
      className={`min-h-[72px] w-full p-4 rounded-md font-body text-lesson font-medium flex items-center justify-between gap-4 text-left transition-all focus-ring select-none cursor-pointer ${stateStyles[state]} ${
        disabled && !isResolved ? "opacity-50 cursor-not-allowed" : ""
      } ${className}`}
    >
      <div className="flex items-center gap-4">
        {/* Letter Badge */}
        <span className="w-10 h-10 rounded-sm bg-cream border-2 border-ink flex items-center justify-center font-heading text-button font-bold text-ink shrink-0">
          {letterBadge}
        </span>
        {/* Answer Text */}
        <span className="text-lesson leading-tight">{label}</span>
      </div>

      {/* State Feedback Icon */}
      {state === "correct" && (
        <div className="w-9 h-9 rounded-full bg-cream border-2 border-ink flex items-center justify-center shrink-0">
          <CheckIcon size={22} className="text-ink" />
        </div>
      )}

      {state === "try_again" && (
        <div className="w-9 h-9 rounded-full bg-cream border-2 border-ink flex items-center justify-center shrink-0">
          <CurvedArrowIcon size={22} className="text-ink" />
        </div>
      )}
    </button>
  );
}

export default QuestionOption;
