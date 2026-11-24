import React from "react";
import { StarIcon } from "@/components/icons";

export interface StarCounterProps {
  count: number;
  className?: string;
  size?: "default" | "large";
}

export function StarCounter({ count, className = "", size = "default" }: StarCounterProps) {
  const isLarge = size === "large";

  return (
    <div
      className={`inline-flex items-center gap-2 bg-sun-tint border-2 border-ink rounded-full px-3.5 py-1.5 shadow-sm text-ink select-none ${className}`}
      aria-label={`${count} stars`}
    >
      <div className="w-6 h-6 flex items-center justify-center text-ink shrink-0">
        <StarIcon size={isLarge ? 28 : 24} className="text-ink fill-sun" />
      </div>
      <span
        className={`font-heading font-bold leading-none ${
          isLarge ? "text-h2" : "text-button"
        }`}
      >
        {count}
      </span>
    </div>
  );
}

export default StarCounter;
