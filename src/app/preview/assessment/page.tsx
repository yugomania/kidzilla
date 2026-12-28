"use client";

import React, { useState } from "react";
import Link from "next/link";
import QuestionCard from "@/components/QuestionCard";
import { Button } from "@/components/design";
import { ArrowLeftIcon } from "@/components/icons";
import { evaluateAnswer } from "@/modules/assessment";
import { PREVIEW_QUESTIONS } from "../fixtures";

export default function PreviewAssessmentPage() {
  const [resetKey, setResetKey] = useState(0);
  const [stageLabel, setStageLabel] = useState<"Practice" | "Assignment">("Practice");
  const [failOnce, setFailOnce] = useState(false);

  return (
    <main className="min-h-screen w-full bg-cream px-4 sm:px-6 py-8">
      <div className="w-full max-w-[780px] mx-auto space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <Link href="/preview">
            <Button variant="secondary" icon={<ArrowLeftIcon size={20} />}>
              Preview Index
            </Button>
          </Link>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setStageLabel("Practice")}
              className={`min-h-[48px] px-4 rounded-sm border-2 border-ink font-heading text-caption cursor-pointer ${
                stageLabel === "Practice" ? "bg-teal text-ink" : "bg-paper text-ink"
              }`}
            >
              Practice Stage
            </button>
            <button
              type="button"
              onClick={() => setStageLabel("Assignment")}
              className={`min-h-[48px] px-4 rounded-sm border-2 border-ink font-heading text-caption cursor-pointer ${
                stageLabel === "Assignment" ? "bg-sun text-ink" : "bg-paper text-ink"
              }`}
            >
              Assignment Stage
            </button>
            <label className="inline-flex items-center gap-2 min-h-[48px] px-3 rounded-sm border-2 border-ink bg-paper font-body text-caption text-ink cursor-pointer">
              <input
                type="checkbox"
                checked={failOnce}
                onChange={(e) => setFailOnce(e.target.checked)}
                className="w-5 h-5"
              />
              <span>Fail Next Save</span>
            </label>
            <Button variant="secondary" onClick={() => setResetKey((k) => k + 1)}>
              Reset All
            </Button>
          </div>
        </header>

        <div className="space-y-1">
          <span className="inline-block px-3 py-1 rounded-full border-2 border-ink bg-sun-tint font-heading text-caption text-ink">
            DEV PREVIEW · Synthetic Fixtures
          </span>
          <h1 className="font-heading text-h1 text-ink">Assessment Question Types</h1>
          <p className="font-body text-body text-ink-soft max-w-[60ch]">
            Reuses the production QuestionCard component across all 4 MVP question formats with
            async retry-safe submission.
          </p>
        </div>

        <div className="space-y-6">
          {PREVIEW_QUESTIONS.map((q, idx) => (
            <QuestionCard
              key={`${q.id}-${resetKey}`}
              question={q}
              questionNumber={idx + 1}
              totalQuestions={PREVIEW_QUESTIONS.length}
              stageLabel={stageLabel}
              onAnswerSubmitted={async (givenAnswer, submissionId) => {
                if (failOnce) {
                  setFailOnce(false);
                  throw new Error(`Simulated failure for ${submissionId}`);
                }
                return {
                  isCorrect: evaluateAnswer(q.type, givenAnswer, q.correctAnswer),
                  explanation: q.explanation,
                };
              }}
            />
          ))}
        </div>
      </div>
    </main>
  );
}
