"use client";

import React from "react";

export type ButtonVariant = "primary" | "subject-math" | "subject-english" | "secondary" | "quiet";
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
  // Variant styles: sticker style with flat colors, 3px ink border, text is ALWAYS ink
  const variantStyles: Record<ButtonVariant, string> = {
    primary: "bg-sun text-ink border-3 border-ink shadow-md active:shadow-none hover:bg-sun",
    "subject-math": "bg-coral text-ink border-3 border-ink shadow-md active:shadow-none hover:bg-coral",
    "subject-english": "bg-teal text-ink border-3 border-ink shadow-md active:shadow-none hover:bg-teal",
    secondary: "bg-cream text-ink border-3 border-ink shadow-md active:shadow-none hover:bg-sun-tint",
    quiet: "bg-transparent text-ink border-0 shadow-none hover:bg-sun-tint/50 active:translate-y-0",
  };

  const sizeStyles: Record<ButtonSize, string> = {
    default: "min-h-[56px] py-3.5 px-6 text-button",
    main: "min-h-[64px] py-4 px-8 text-button",
  };

  // Sticker press-down effect: element moves down by shadow height (5px) on active press
  const pressDownClass =
    variant === "quiet"
      ? ""
      : "motion-safe:transition-transform motion-safe:duration-150 motion-safe:ease-out active:translate-y-[5px]";

  const disabledStyles = disabled
    ? "opacity-50 cursor-not-allowed shadow-none active:translate-y-0 active:shadow-none"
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
