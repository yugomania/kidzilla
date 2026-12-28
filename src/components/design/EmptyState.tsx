import React from "react";
import { Card } from "./Card";
import { Button, ButtonLink } from "./Button";

export interface EmptyStateProps {
  title: string;
  description: string;
  icon?: React.ReactNode;
  actionLabel?: string;
  actionHref?: string;
  onAction?: () => void;
  className?: string;
}

export function EmptyState({
  title,
  description,
  icon,
  actionLabel,
  actionHref,
  onAction,
  className = "",
}: EmptyStateProps) {
  return (
    <Card
      variant="lavender"
      className={`flex flex-col items-center text-center gap-4 py-10 px-6 ${className}`}
    >
      {icon && (
        <div className="w-16 h-16 rounded-full bg-paper border-2 border-lavender-border flex items-center justify-center text-deep-purple">
          {icon}
        </div>
      )}
      <div className="space-y-2 max-w-[46ch]">
        <h2 className="font-heading text-h2 text-deep-purple text-center">{title}</h2>
        <p className="font-body text-body text-ink-soft text-center">{description}</p>
      </div>
      {actionLabel && actionHref && (
        <ButtonLink href={actionHref} variant="primary">{actionLabel}</ButtonLink>
      )}
      {actionLabel && !actionHref && onAction && (
        <Button variant="primary" onClick={onAction}>
          {actionLabel}
        </Button>
      )}
    </Card>
  );
}

export default EmptyState;
