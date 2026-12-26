import React from "react";

export type CardVariant =
  | "cream"
  | "lavender"
  | "forest-tint"
  | "gold-tint"
  | "coral-tint"
  | "teal-tint"
  | "sun-tint"
  | "sky-tint"
  | "paper";

export interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: CardVariant;
  children: React.ReactNode;
  className?: string;
  isParentMode?: boolean;
}

export function Card({
  variant = "paper",
  isParentMode = false,
  children,
  className = "",
  ...props
}: CardProps) {
  const bgStyles: Record<CardVariant, string> = {
    cream: "bg-cream border-lavender-border",
    lavender: "bg-lavender border-lavender-border",
    "forest-tint": "bg-forest-tint border-forest",
    "gold-tint": "bg-gold-tint border-gold",
    "sun-tint": "bg-gold-tint border-gold",
    "coral-tint": "bg-coral-tint border-coral",
    "teal-tint": "bg-teal-tint border-teal",
    "sky-tint": "bg-teal-tint border-teal",
    paper: "bg-paper border-lavender-border",
  };

  const modeClasses = isParentMode
    ? "border-2 rounded-md shadow-soft p-5 text-body bg-paper border-lavender-border"
    : `border-2 rounded-lg shadow-soft p-6 text-lesson ${bgStyles[variant]}`;

  return (
    <div
      className={`text-ink text-left transition-all ${modeClasses} ${className}`}
      {...props}
    >
      {children}
    </div>
  );
}

export default Card;
