import React from "react";

export type CardVariant = "cream" | "sun-tint" | "coral-tint" | "teal-tint" | "sky-tint" | "paper";

export interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: CardVariant;
  children: React.ReactNode;
  className?: string;
  isParentMode?: boolean;
}

export function Card({
  variant = "cream",
  isParentMode = false,
  children,
  className = "",
  ...props
}: CardProps) {
  const bgStyles: Record<CardVariant, string> = {
    cream: "bg-cream",
    "sun-tint": "bg-sun-tint",
    "coral-tint": "bg-coral-tint",
    "teal-tint": "bg-teal-tint",
    "sky-tint": "bg-sky-tint",
    paper: "bg-paper",
  };

  // Child mode: 3px ink border, radius-md (20px), shadow-md (0 5px 0 ink)
  // Parent mode: paper card, 2px ink border, radius-sm (12px), shadow-sm (0 3px 0 ink), calmer density
  const borderAndShadow = isParentMode
    ? "border-2 border-ink rounded-sm shadow-sm p-4 text-body"
    : "border-3 border-ink rounded-md shadow-md p-6 text-lesson";

  const effectiveBg = isParentMode ? "bg-paper" : bgStyles[variant];

  return (
    <div
      className={`text-ink text-left transition-all ${effectiveBg} ${borderAndShadow} ${className}`}
      {...props}
    >
      {children}
    </div>
  );
}

export default Card;
