"use client";

import React, { useState } from "react";
import {
  Button,
  Card,
  FeedbackBanner,
  QuestionOption,
  SpeakerButton,
  type QuestionOptionState,
} from "@/components/design";
import { ArrowRightIcon, CheckIcon, CurvedArrowIcon } from "@/components/icons";
import { evaluateAnswer, type Question } from "@/modules/assessment";

interface QuestionCardProps {
  question: Question;
  questionNumber: number;
  totalQuestions: number;
  onAnswerSubmitted: (givenAnswer: string, isCorrect: boolean) => void;
}

export default function QuestionCard({
  question,
  questionNumber,
  totalQuestions,
  onAnswerSubmitted,
}: QuestionCardProps) {
  const [selectedAnswer, setSelectedAnswer] = useState<string>("");
  const [numberInput, setNumberInput] = useState<string>("");
  const [hasSubmitted, setHasSubmitted] = useState<boolean>(false);
  const [isCorrect, setIsCorrect] = useState<boolean | null>(null);

  const handleSelectOption = (option: string) => {
    if (hasSubmitted) return;
    setSelectedAnswer(option);
  };

  const handleNumberKey = (digit: string) => {
    if (hasSubmitted) return;
    if (numberInput.length < 4) {
      setNumberInput((prev) => prev + digit);
    }
  };

  const handleBackspace = () => {
    if (hasSubmitted) return;
    setNumberInput((prev) => prev.slice(0, -1));
  };

  const handleSubmit = (answerToSubmit?: string) => {
    const finalAnswer =
      answerToSubmit || (question.type === "number_entry" ? numberInput : selectedAnswer);

    if (!finalAnswer && finalAnswer !== "0") return;

    const correct = evaluateAnswer(question.type, finalAnswer, question.correctAnswer);
    setIsCorrect(correct);
    setHasSubmitted(true);
    onAnswerSubmitted(finalAnswer, correct);
  };

  const resolveOptionState = (optionLabel: string): QuestionOptionState => {
    const isSelected = selectedAnswer.toLowerCase() === optionLabel.toLowerCase();
    if (!hasSubmitted) {
      return isSelected ? "selected" : "default";
    }
    if (optionLabel.toLowerCase() === question.correctAnswer.toLowerCase()) {
      return "correct";
    }
    if (isSelected) {
      return "try_again";
    }
    return "default";
  };

  return (
    <Card variant="cream" className="w-full flex flex-col gap-5">
      {/* Header Row with Question Counter & SpeakerButton */}
      <div className="flex items-center justify-between gap-3 pb-3 border-b-2 border-ink/20">
        <span className="font-heading text-caption uppercase tracking-wider px-3.5 py-1.5 bg-sun-tint border-2 border-ink rounded-full text-ink">
          Question {questionNumber} of {totalQuestions}
        </span>

        <SpeakerButton label="Read question aloud" textToRead={question.prompt} />
      </div>

      {/* Prompt (Andika 24px+, max 60ch) */}
      <h2 className="font-body text-lesson font-bold text-ink leading-snug max-w-[60ch]">
        {question.prompt}
      </h2>

      {/* 1. Multiple Choice */}
      {question.type === "multiple_choice" && (
        <div className="grid grid-cols-1 gap-3">
          {question.options.map((opt, idx) => (
            <QuestionOption
              key={`${question.id}-opt-${idx}`}
              label={opt}
              index={idx}
              state={resolveOptionState(opt)}
              disabled={hasSubmitted}
              onClick={() => handleSelectOption(opt)}
            />
          ))}
        </div>
      )}

      {/* 2. True / False */}
      {question.type === "true_false" && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {["True", "False"].map((label, idx) => (
            <QuestionOption
              key={label}
              label={label}
              index={idx}
              state={resolveOptionState(label)}
              disabled={hasSubmitted}
              onClick={() => handleSelectOption(label)}
            />
          ))}
        </div>
      )}

      {/* 3. Number Entry (Touch Keypad, Andika 32px numbers) */}
      {question.type === "number_entry" && (
        <div className="flex flex-col items-center gap-4">
          <div
            aria-label="Entered number"
            className="w-full text-center py-4 px-5 bg-paper border-3 border-ink rounded-md font-body text-math font-bold tracking-widest text-ink min-h-[68px] flex items-center justify-center shadow-sm"
          >
            {numberInput || <span className="text-ink-soft">_</span>}
          </div>

          {!hasSubmitted && (
            <div className="grid grid-cols-3 gap-3 w-full max-w-xs">
              {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((digit) => (
                <button
                  key={digit}
                  type="button"
                  onClick={() => handleNumberKey(digit)}
                  className="min-h-btn py-3 bg-cream border-3 border-ink rounded-md shadow-sm hover:bg-sun-tint active:translate-y-[3px] active:shadow-none font-body text-math font-bold text-ink focus-ring cursor-pointer"
                >
                  {digit}
                </button>
              ))}
              <button
                type="button"
                onClick={handleBackspace}
                aria-label="Clear last digit"
                className="min-h-btn py-3 bg-sun-tint border-3 border-ink rounded-md shadow-sm hover:bg-sun active:translate-y-[3px] active:shadow-none text-ink flex items-center justify-center focus-ring cursor-pointer"
              >
                <CurvedArrowIcon size={24} />
              </button>
              <button
                type="button"
                onClick={() => handleNumberKey("0")}
                className="min-h-btn py-3 bg-cream border-3 border-ink rounded-md shadow-sm hover:bg-sun-tint active:translate-y-[3px] active:shadow-none font-body text-math font-bold text-ink focus-ring cursor-pointer"
              >
                0
              </button>
              <button
                type="button"
                disabled={!numberInput}
                onClick={() => handleSubmit()}
                aria-label="Check answer"
                className="min-h-btn py-3 bg-sun border-3 border-ink rounded-md shadow-sm hover:bg-sun active:translate-y-[3px] active:shadow-none disabled:opacity-50 disabled:cursor-not-allowed text-ink font-heading text-button flex items-center justify-center gap-1 focus-ring cursor-pointer"
              >
                <CheckIcon size={22} />
                <span>OK</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* Instant Feedback Banner (leaf green or tangerine, never red) */}
      {hasSubmitted && isCorrect !== null && (
        <FeedbackBanner
          variant={isCorrect ? "correct" : "try_again"}
          message={question.explanation}
        />
      )}

      {/* Submit Button for Multiple Choice & True/False */}
      {!hasSubmitted && question.type !== "number_entry" && (
        <Button
          type="button"
          variant="primary"
          size="main"
          disabled={!selectedAnswer}
          onClick={() => handleSubmit()}
          icon={<ArrowRightIcon size={22} />}
          className="w-full"
        >
          Check My Answer
        </Button>
      )}
    </Card>
  );
}
