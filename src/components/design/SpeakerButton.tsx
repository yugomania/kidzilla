"use client";

import React, { useEffect, useRef, useState } from "react";
import { VolumeX } from "lucide-react";
import { SpeakerIcon } from "@/components/icons";
import { selectLocalEnglishVoice } from "@/components/accessibility/local-speech";

export interface SpeakerButtonProps {
  label?: string;
  textToRead?: string;
  onSpeak?: () => void;
  className?: string;
  disabled?: boolean;
}

// Only one Kidzilla read-aloud can run at a time, even if several controls
// are visible. The active owner stops on navigation or another user action.
let active: { utterance: SpeechSynthesisUtterance; stop: () => void } | null = null;

export function SpeakerButton({
  label = "Read text aloud",
  textToRead,
  onSpeak,
  className = "",
  disabled = false,
}: SpeakerButtonProps) {
  const current = useRef<SpeechSynthesisUtterance | null>(null);
  const [status, setStatus] = useState<"idle" | "playing" | "unavailable">("idle");

  // Cancel only speech started by this control when its text changes or
  // its lesson/card unmounts. Leave other controls' speech alone.
  useEffect(() => {
    setStatus("idle");
    return () => {
      if (current.current && active?.utterance === current.current) {
        active = null;
        window.speechSynthesis?.cancel();
      }
      current.current = null;
    };
  }, [textToRead, disabled]);

  const handleClick = () => {
    if (disabled) return;
    if (current.current && active?.utterance === current.current) {
      active.stop();
      return;
    }
    if (!textToRead?.trim() || typeof window.speechSynthesis === "undefined" ||
        typeof window.SpeechSynthesisUtterance === "undefined") {
      setStatus("unavailable");
      return;
    }

    const engine = window.speechSynthesis;
    // The browser reports whether a voice is backed by a local speech service.
    // Child names, questions and replies are never passed to a non-local voice.
    const voice = selectLocalEnglishVoice(engine.getVoices());
    if (!voice) {
      setStatus("unavailable");
      return;
    }

    active?.stop();
    const utterance = new SpeechSynthesisUtterance(textToRead);
    utterance.voice = voice;
    utterance.lang = voice.lang;
    utterance.rate = 0.9;
    current.current = utterance;
    const stop = () => {
      if (active?.utterance !== utterance) return;
      active = null;
      current.current = null;
      engine.cancel();
      setStatus("idle");
    };
    active = { utterance, stop };
    utterance.onend = () => {
      if (active?.utterance !== utterance) return;
      active = null;
      current.current = null;
      setStatus("idle");
    };
    utterance.onerror = () => {
      if (active?.utterance !== utterance) return;
      active = null;
      current.current = null;
      setStatus("unavailable");
    };
    try {
      setStatus("playing");
      engine.speak(utterance);
      onSpeak?.();
    } catch {
      if (active?.utterance === utterance) {
        active = null;
        engine.cancel();
      }
      current.current = null;
      setStatus("unavailable");
    }
  };

  const playing = status === "playing";
  const actionLabel = playing ? "Stop reading aloud" : label;
  return (
    <span className="inline-flex flex-col items-center gap-1 shrink-0 max-w-full">
      <button
        type="button"
        onClick={handleClick}
        disabled={disabled}
        aria-label={actionLabel}
        aria-pressed={playing}
        title={status === "unavailable" ? "No local read-aloud voice is available on this device" : actionLabel}
        className={`w-14 h-14 min-w-[56px] min-h-[56px] rounded-full border-3 border-ink shadow-sm bg-sun-tint text-ink flex items-center justify-center focus-ring motion-safe:transition-colors select-none cursor-pointer ${playing ? "bg-sun ring-4 ring-sun-tint" : "hover:bg-sun"} ${disabled ? "opacity-50 cursor-not-allowed shadow-none" : ""} ${className}`}
      >
        {status === "unavailable" ? <VolumeX aria-hidden="true" size={28} /> :
          <SpeakerIcon aria-hidden="true" size={28} className="text-ink" />}
      </button>
      {status === "unavailable" && (
        <span role="status" className="font-body text-caption text-ink-soft text-center max-w-[105px] leading-tight">No local voice</span>
      )}
    </span>
  );
}

export default SpeakerButton;
