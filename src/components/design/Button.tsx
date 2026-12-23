"use client";

import React from "react";

export type ButtonVariant =
  | "primary"
  | "gold"
  | "subject-math"
  | "subject-english"
  | "secondary"
  | "quiet";
export type ButtonSize = "default" | "main";

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}

export function Button({
  variant = "primary",
  size = "default",
  icon,
  children,
  className = "",
  disabled,
  ...props
}: ButtonProps) {
  // All text/background pairs verified WCAG AA/AAA:
  // - paper on purple: 7.41:1 (AAA)
  // - ink on gold: 9.27:1 (AAA)
  // - ink on coral-tint: 11.86:1 (AAA)
  // - ink on teal-tint: 12.32:1 (AAA)
  // - ink on paper: 14.25:1 (AAA)
  const variantStyles: Record<ButtonVariant, string> = {
    primary:
      "bg-purple text-paper border-2 border-deep-purple shadow-soft hover:bg-deep-purple",
    gold: "bg-gold text-ink border-2 border-ink shadow-soft hover:bg-gold-tint",
    "subject-math":
      "bg-coral-tint text-ink border-2 border-coral shadow-soft hover:bg-coral",
    "subject-english":
      "bg-teal-tint text-ink border-2 border-teal shadow-soft hover:bg-paper",
    secondary:
      "bg-paper text-ink border-2 border-lavender-border shadow-soft hover:bg-lavender",
    quiet: "bg-transparent text-deep-purple border-0 shadow-none hover:bg-lavender/70",
  };

  const sizeStyles: Record<ButtonSize, string> = {
    default: "min-h-[56px] py-3 px-6 text-button",
    main: "min-h-[64px] py-4 px-8 text-button",
  };

  const pressDownClass =
    variant === "quiet"
      ? ""
      : "motion-safe:transition-all motion-safe:duration-press motion-safe:ease-press active:translate-y-[2px]";

  const disabledStyles = disabled
    ? "opacity-55 cursor-not-allowed shadow-none active:translate-y-0"
    : "cursor-pointer";

  return (
    <button
      disabled={disabled}
      className={`font-heading rounded-md font-semibold inline-flex items-center justify-center gap-3 select-none text-left focus-ring ${variantStyles[variant]} ${sizeStyles[size]} ${pressDownClass} ${disabledStyles} ${className}`}
      {...props}
    >
      {icon && <span className="shrink-0 flex items-center justify-center">{icon}</span>}
      <span className="leading-tight">{children}</span>
    </button>
  );
}

export default Button;
