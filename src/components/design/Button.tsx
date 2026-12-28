"use client";

import React from "react";
import Link from "next/link";

export type ButtonVariant =
  | "primary"
  | "gold"
  | "subject-math"
  | "subject-english"
  | "secondary"
  | "quiet";
export type ButtonSize = "default" | "main";

interface ButtonAppearance {
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}

export interface ButtonProps extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "children" | "className">, ButtonAppearance {}

export type ButtonLinkProps = Omit<React.ComponentProps<typeof Link>, "children" | "className"> & ButtonAppearance;

// Shared visual styles; a navigation action is a single anchor, while an
// in-page action is a native button. Never nest one interactive control in another.
const variantStyles: Record<ButtonVariant, string> = {
  primary: "bg-purple text-paper border-2 border-deep-purple shadow-soft hover:bg-deep-purple",
  gold: "bg-gold text-ink border-2 border-ink shadow-soft hover:bg-gold-tint",
  "subject-math": "bg-coral-tint text-ink border-2 border-coral shadow-soft hover:bg-coral",
  "subject-english": "bg-teal-tint text-ink border-2 border-teal shadow-soft hover:bg-paper",
  secondary: "bg-paper text-ink border-2 border-lavender-border shadow-soft hover:bg-lavender",
  quiet: "bg-transparent text-deep-purple border-0 shadow-none hover:bg-lavender/70",
};

const sizeStyles: Record<ButtonSize, string> = {
  default: "min-h-[56px] py-3 px-6 text-button",
  main: "min-h-[64px] py-4 px-8 text-button",
};

function buttonClasses(variant: ButtonVariant, size: ButtonSize, className: string, disabled = false) {
  const press = variant === "quiet" ? "" : "motion-safe:transition-all motion-safe:duration-press motion-safe:ease-press active:translate-y-[2px]";
  const state = disabled ? "opacity-55 cursor-not-allowed shadow-none active:translate-y-0" : "cursor-pointer";
  return `font-heading rounded-md font-semibold inline-flex items-center justify-center gap-3 select-none text-left focus-ring ${variantStyles[variant]} ${sizeStyles[size]} ${press} ${state} ${className}`;
}

function ButtonContent({ icon, children }: Pick<ButtonAppearance, "icon" | "children">) {
  return <>
    {icon && <span aria-hidden="true" className="shrink-0 flex items-center justify-center">{icon}</span>}
    <span className="leading-tight">{children}</span>
  </>;
}

export function Button({ variant = "primary", size = "default", icon, children, className = "", disabled, type, ...props }: ButtonProps) {
  return (
    <button type={type} disabled={disabled} className={buttonClasses(variant, size, className, disabled)} {...props}>
      <ButtonContent icon={icon}>{children}</ButtonContent>
    </button>
  );
}

export function ButtonLink({ variant = "primary", size = "default", icon, children, className = "", ...props }: ButtonLinkProps) {
  return (
    <Link {...props} className={buttonClasses(variant, size, className)}>
      <ButtonContent icon={icon}>{children}</ButtonContent>
    </Link>
  );
}

export default Button;
