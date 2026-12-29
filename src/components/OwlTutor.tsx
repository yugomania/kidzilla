"use client";

import React, { useRef, useState } from "react";
import Mascot from "@/components/Mascot";
import { SpeakerButton } from "@/components/design";
import { StarIcon, StoryTreehouseIcon } from "@/components/icons";
import styles from "./OwlTutor.module.css";

export type OwlTutorMode = "explain_simply" | "example";

export interface OwlTutorReply {
  reply: string;
  source: string;
  generated: boolean;
}

export interface OwlTutorProps {
  lessonId: string;
  lessonTitle?: string;
  /** Preview-only override for deterministic offline stub replies. Production always calls /api/child/tutor. */
  onAskOverride?: (mode: OwlTutorMode) => Promise<OwlTutorReply>;
}

const PRESETS: Array<{
  mode: OwlTutorMode;
  label: string;
  icon: React.ReactNode;
}> = [
  {
    mode: "explain_simply",
    label: "Explain simply",
    icon: <StoryTreehouseIcon size={22} />,
  },
  {
    mode: "example",
    label: "Show an example",
    icon: <StarIcon size={22} />,
  },
];

export default function OwlTutor({ lessonId, lessonTitle, onAskOverride }: OwlTutorProps) {
  const busyRef = useRef(false);
  const [busy, setBusy] = useState(false);
  const [activeMode, setActiveMode] = useState<OwlTutorMode | null>(null);
  const [answer, setAnswer] = useState<OwlTutorReply | null>(null);
  const [error, setError] = useState("");

  async function ask(mode: OwlTutorMode) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setActiveMode(mode);
    setError("");
    setAnswer(null);

    try {
      if (onAskOverride) {
        const result = await onAskOverride(mode);
        setAnswer(result);
        return;
      }

      const res = await fetch("/api/child/tutor", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ lessonId, mode }),
      });
      const data = (await res.json().catch(() => ({}))) as Partial<OwlTutorReply> & {
        error?: string;
      };
      if (!res.ok || !data.reply) {
        setError(
          data.error ||
            "Owl help is resting right now. Read the Lesson Key Idea above and give it another try!"
        );
        return;
      }
      setAnswer({
        reply: data.reply,
        source: data.source || lessonTitle || "This lesson",
        generated: Boolean(data.generated),
      });
    } catch {
      setError(
        "Owl help is resting right now. Read the Lesson Key Idea above and try again soon!"
      );
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  return (
    <section className={styles.panel} aria-label="Owl lesson help">
      <div className={styles.intro}>
        <div className={styles.owlWrap}>
          <Mascot variant="owl" className={styles.owl} sizes="96px" />
        </div>
        <div className={styles.introText}>
          <span className={styles.badge}>Owl Companion</span>
          <h2>Ask Owl</h2>
          <p>Tap a helper button to hear this idea in a friendly new way.</p>
        </div>
      </div>

      {/* Approved preset buttons only — free-text input remains disabled */}
      <div className={styles.actions} role="group" aria-label="Owl help options">
        {PRESETS.map((preset) => {
          const isActive = activeMode === preset.mode;
          return (
            <button
              key={preset.mode}
              type="button"
              disabled={busy}
              aria-pressed={isActive && Boolean(answer)}
              onClick={() => void ask(preset.mode)}
              className={`${styles.presetBtn} ${isActive ? styles.presetBtnActive : ""}`}
            >
              {preset.icon}
              <span>{preset.label}</span>
            </button>
          );
        })}
      </div>

      <div className={styles.liveRegion} aria-live="polite">
        {busy && <p className={styles.loading}>Owl is thinking of a helpful tip…</p>}

        {error && (
          <p className={styles.error} role="alert">
            {error}
          </p>
        )}

        {answer && (
          <div className={styles.answer}>
            <div className={styles.answerHeader}>
              <p className={styles.answerReply}>{answer.reply}</p>
              <SpeakerButton
                label="Read Owl's explanation aloud"
                textToRead={answer.reply}
              />
            </div>
            <p className={styles.answerMeta}>
              {answer.generated ? "AI lesson help" : "Guided lesson help"} · Source:{" "}
              {answer.source}
            </p>
          </div>
        )}
      </div>
    </section>
  );
}
