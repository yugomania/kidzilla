"use client";

import React, { useState } from "react";
import { SpeakerIcon } from "@/components/icons";

export interface SpeakerButtonProps {
  label?: string;
  textToRead?: string;
  onSpeak?: () => void;
  className?: string;
  disabled?: boolean;
}

export function SpeakerButton({
  label = "Read text aloud",
  textToRead,
  onSpeak,
  className = "",
  disabled = false,
}: SpeakerButtonProps) {
  const [isPlaying, setIsPlaying] = useState(false);

  const handleClick = () => {
    if (disabled) return;
    setIsPlaying(true);
    onSpeak?.();
    // Placeholder behavior: pulses for 1.2s then returns to idle (no external audio requests)
    setTimeout(() => {
      setIsPlaying(false);
    }, 1200);
  };

  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={disabled}
      aria-label={label}
      title={label}
      className={`w-14 h-14 min-w-[56px] min-h-[56px] rounded-full border-3 border-ink shadow-sm bg-sun-tint text-ink flex items-center justify-center focus-ring motion-safe:transition-all motion-safe:duration-150 active:translate-y-[3px] active:shadow-none select-none cursor-pointer ${
        isPlaying ? "bg-sun ring-4 ring-sun-tint" : "hover:bg-sun"
      } ${disabled ? "opacity-50 cursor-not-allowed shadow-none active:translate-y-0" : ""} ${className}`}
    >
      <SpeakerIcon
        size={28}
        className={`text-ink ${isPlaying ? "motion-safe:animate-bounce" : ""}`}
      />
      <span className="sr-only">{textToRead || label}</span>
    </button>
  );
}

export default SpeakerButton;
