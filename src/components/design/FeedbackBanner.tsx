import React from "react";
import { CheckIcon, CurvedArrowIcon } from "@/components/icons";

export type FeedbackVariant = "correct" | "try_again";

export interface FeedbackBannerProps {
  variant: FeedbackVariant;
  message: string;
  title?: string;
  className?: string;
}

export function FeedbackBanner({
  variant,
  message,
  title,
  className = "",
}: FeedbackBannerProps) {
  const isCorrect = variant === "correct";
  const defaultTitle = isCorrect ? "Awesome!" : "Let's Try Again!";

  // forest-tint + ink = 12.35:1 (AAA); gold-tint + ink = 12.70:1 (AAA).
  // Shape and icon reinforce status alongside colour (never colour alone).
  return (
    <div
      role={isCorrect ? "status" : "alert"}
      aria-live={isCorrect ? "polite" : "assertive"}
      className={`p-4 sm:p-5 border-2 flex items-start gap-4 text-ink shadow-soft ${
        isCorrect
          ? "bg-forest-tint border-forest rounded-md"
          : "bg-gold-tint border-gold rounded-lg rounded-bl-sm"
      } ${className}`}
    >
      <div
        className={`w-12 h-12 rounded-full border-2 border-ink flex items-center justify-center shrink-0 ${
          isCorrect ? "bg-paper text-forest" : "bg-gold text-ink"
        }`}
      >
        {isCorrect ? <CheckIcon size={24} /> : <CurvedArrowIcon size={24} />}
      </div>
      <div className="space-y-1 min-w-0">
        <p className="font-heading text-h2 text-deep-purple leading-tight">
          {title ?? defaultTitle}
        </p>
        <p className="font-body text-body text-ink max-w-[60ch]">{message}</p>
      </div>
    </div>
  );
}

export default FeedbackBanner;
