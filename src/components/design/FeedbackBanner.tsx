import React from "react";
import { CheckIcon, CurvedArrowIcon } from "@/components/icons";

export type FeedbackVariant = "correct" | "try_again";

export interface FeedbackBannerProps {
  variant: FeedbackVariant;
  message?: string;
  className?: string;
}

export function FeedbackBanner({
  variant,
  message,
  className = "",
}: FeedbackBannerProps) {
  const isCorrect = variant === "correct";

  // Design Spec #8 & #11:
  // Correct: leaf green (#5CC46B), check icon, rounded-lg (28px)
  // Try again: tangerine (#FF9F43), curved-arrow icon, speech-bubble shape with tail. NEVER red.
  // Text is always ink (#2B2A4C).
  const defaultMessage = isCorrect
    ? "Super job! You've got this!"
    : "Let's give it another go! You can do it.";

  return (
    <div
      role="status"
      className={`border-3 border-ink shadow-md p-5 text-ink flex items-start gap-4 transition-all text-left relative ${
        isCorrect
          ? "bg-leaf rounded-lg"
          : "bg-tangerine rounded-md rounded-bl-none after:content-[''] after:absolute after:-bottom-3.5 after:left-6 after:border-solid after:border-t-tangerine after:border-t-[14px] after:border-r-transparent after:border-r-[14px] after:border-b-0 after:border-l-0"
      } ${className}`}
    >
      <div className="w-10 h-10 rounded-full bg-cream border-2 border-ink flex items-center justify-center shrink-0 mt-0.5">
        {isCorrect ? (
          <CheckIcon size={24} className="text-ink" />
        ) : (
          <CurvedArrowIcon size={24} className="text-ink" />
        )}
      </div>

      <div className="flex-1">
        <span className="font-heading text-h2 block leading-snug">
          {isCorrect ? "Super Star!" : "Good Try!"}
        </span>
        <p className="font-body text-lesson font-medium mt-0.5">
          {message || defaultMessage}
        </p>
      </div>
    </div>
  );
}

export default FeedbackBanner;
