import React from "react";

export type StatusBadgeTone =
  | "neutral"
  | "lavender"
  | "success"
  | "warning"
  | "coral"
  | "teal"
  | "purple";

export interface StatusBadgeProps {
  children: React.ReactNode;
  tone?: StatusBadgeTone;
  className?: string;
}

const TONE_CLASSES: Record<StatusBadgeTone, string> = {
  neutral: "bg-cream text-ink border-lavender-border",
  lavender: "bg-lavender text-deep-purple border-lavender-border",
  success: "bg-forest-tint text-ink border-forest",
  warning: "bg-gold-tint text-ink border-gold",
  coral: "bg-coral-tint text-ink border-coral",
  teal: "bg-teal-tint text-ink border-teal",
  purple: "bg-purple text-paper border-deep-purple",
};

export function StatusBadge({
  children,
  tone = "neutral",
  className = "",
}: StatusBadgeProps) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border-2 font-heading text-caption leading-none whitespace-nowrap ${TONE_CLASSES[tone]} ${className}`}
    >
      {children}
    </span>
  );
}

export default StatusBadge;
