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

  return (
    <main className="w-full max-w-[760px] mx-auto px-4 sm:px-6 py-8 space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <Link href="/preview">
          <Button variant="secondary" icon={<ArrowLeftIcon size={20} />}>
            Preview Index
          </Button>
        </Link>
        <Button variant="secondary" onClick={() => setResetKey((k) => k + 1)}>
          Reset All Questions
        </Button>
      </header>

      <div className="space-y-1">
        <h1 className="font-heading text-h1 text-ink">Assessment Question Types</h1>
        <p className="font-body text-body text-ink-soft">
          Reuses the production <code>QuestionCard</code> component across all 4 MVP question
          formats.
        </p>
      </div>

      <div className="space-y-6">
        {PREVIEW_QUESTIONS.map((q, idx) => (
          <QuestionCard
            key={`${q.id}-${resetKey}`}
            question={q}
            questionNumber={idx + 1}
            totalQuestions={PREVIEW_QUESTIONS.length}
            onAnswerSubmitted={async (givenAnswer) => ({
              isCorrect: evaluateAnswer(q.type, givenAnswer, q.correctAnswer),
              explanation: q.explanation,
            })}
          />
        ))}
      </div>
    </main>
  );
}
