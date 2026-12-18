"use client";

import React, { useMemo, useState } from "react";
import styles from "./QuestionCard.module.css";
import {
  Button,
  Card,
  FeedbackBanner,
  QuestionOption,
  SpeakerButton,
  type QuestionOptionState,
} from "@/components/design";
import { ArrowRightIcon, CheckIcon, CurvedArrowIcon } from "@/components/icons";
import { evaluateAnswer, parseTapToMatchPairs, type Question } from "@/modules/assessment";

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
  const [selectedLeft, setSelectedLeft] = useState<string | null>(null);
  const [matchedPairs, setMatchedPairs] = useState<Record<string, string>>({});
  const [hasSubmitted, setHasSubmitted] = useState<boolean>(false);
  const [isCorrect, setIsCorrect] = useState<boolean | null>(null);

  const tapPairs = useMemo(
    () => (question.type === "tap_to_match" ? parseTapToMatchPairs(question.options) : []),
    [question.type, question.options]
  );

  // Stable deterministic ordering for right-hand items that avoids trivial straight-across alignment
  const shuffledRightItems = useMemo(() => {
    if (tapPairs.length <= 1) return tapPairs.map((p) => p.right);
    const items = tapPairs.map((p) => p.right);
    return [...items.slice(1), items[0]];
  }, [tapPairs]);

  const handleSelectLeft = (leftItem: string) => {
    if (hasSubmitted) return;
    if (selectedLeft === leftItem) {
      setSelectedLeft(null);
      return;
    }
    setSelectedLeft(leftItem);
  };

  const handleSelectRight = (rightItem: string) => {
    if (hasSubmitted) return;
    if (!selectedLeft) return;
    setMatchedPairs((prev) => {
      const next: Record<string, string> = {};
      for (const [k, v] of Object.entries(prev)) {
        if (v !== rightItem && k !== selectedLeft) {
          next[k] = v;
        }
      }
      next[selectedLeft] = rightItem;
      return next;
    });
    setSelectedLeft(null);
  };

  const handleClearMatch = (leftItem: string) => {
    if (hasSubmitted) return;
    setMatchedPairs((prev) => {
      const next = { ...prev };
      delete next[leftItem];
      return next;
    });
  };

  const allTapPairsMatched =
    question.type === "tap_to_match" &&
    tapPairs.length > 0 &&
    tapPairs.every((p) => Boolean(matchedPairs[p.left]));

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
    let finalAnswer = answerToSubmit;
    if (!finalAnswer) {
      if (question.type === "number_entry") {
        finalAnswer = numberInput;
      } else if (question.type === "tap_to_match") {
        const pairList = tapPairs.map((p) => ({
          left: p.left,
          right: matchedPairs[p.left] ?? "",
        }));
        finalAnswer = JSON.stringify(pairList);
      } else {
        finalAnswer = selectedAnswer;
      }
    }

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
    <Card variant="cream" className={styles.card}>
      {/* Header Row with Question Counter & SpeakerButton */}
      <div className={styles.header}>
        <span className="font-heading text-caption uppercase tracking-wider px-3.5 py-1.5 bg-sun-tint border-2 border-ink rounded-full text-ink">
          Question {questionNumber} of {totalQuestions}
        </span>

        <SpeakerButton label="Read question aloud" textToRead={question.prompt} />
      </div>

      <progress className={styles.progress} aria-label="Question progress" value={questionNumber} max={Math.max(1,totalQuestions)} />
      {/* Prompt (Andika 24px+, max 60ch) */}
      <h2 className="font-body text-lesson font-bold text-ink leading-snug max-w-[60ch]">
        {question.prompt}
      </h2>

      {/* 1. Multiple Choice */}
      {question.type === "multiple_choice" && (
        <div className="grid grid-cols-1 gap-3">
          {question.options
            .filter((opt): opt is string => typeof opt === "string")
            .map((opt, idx) => (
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

      {/* 4. Tap-to-Match (Pair left items with right items) */}
      {question.type === "tap_to_match" && (
        <div className="space-y-4">
          <p className="font-body text-body text-ink-soft">
            Tap one card on the left, then tap its match on the right.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-3" aria-label="Left match items">
              {tapPairs.map((pair, idx) => {
                const matchedRight = matchedPairs[pair.left];
                const isSelectedLeft = selectedLeft === pair.left;
                const pairExpectedRight = pair.right;
                const pairCorrect =
                  hasSubmitted &&
                  matchedRight?.trim().toLowerCase() === pairExpectedRight.trim().toLowerCase();

                let fillClass = "bg-paper";
                if (hasSubmitted) {
                  fillClass = pairCorrect ? "bg-leaf" : "bg-tangerine";
                } else if (isSelectedLeft) {
                  fillClass = "bg-sun";
                } else if (matchedRight) {
                  fillClass = "bg-sun-tint";
                }

                return (
                  <button
                    key={`${question.id}-left-${idx}`}
                    type="button"
                    disabled={hasSubmitted}
                    onClick={() =>
                      matchedRight && !isSelectedLeft
                        ? handleClearMatch(pair.left)
                        : handleSelectLeft(pair.left)
                    }
                    className={`w-full min-h-[72px] p-4 border-3 border-ink rounded-md shadow-sm flex items-center justify-between gap-3 text-left font-body text-lesson text-ink focus-ring cursor-pointer disabled:cursor-default ${fillClass}`}
                  >
                    <span className="font-bold">{pair.left}</span>
                    <span className="px-2.5 py-1 bg-cream border-2 border-ink rounded-full font-heading text-caption shrink-0">
                      {matchedRight ? `#${idx + 1}: ${matchedRight}` : `#${idx + 1}`}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="space-y-3" aria-label="Right match items">
              {shuffledRightItems.map((rightItem, idx) => {
                const matchedLeftIndex = tapPairs.findIndex(
                  (p) => matchedPairs[p.left] === rightItem
                );
                const isUsed = matchedLeftIndex !== -1;

                return (
                  <button
                    key={`${question.id}-right-${idx}`}
                    type="button"
                    disabled={hasSubmitted || !selectedLeft}
                    onClick={() => handleSelectRight(rightItem)}
                    className={`w-full min-h-[72px] p-4 border-3 border-ink rounded-md shadow-sm flex items-center justify-between gap-3 text-left font-body text-lesson text-ink focus-ring cursor-pointer disabled:opacity-75 disabled:cursor-default ${
                      isUsed ? "bg-sun-tint" : "bg-cream hover:bg-sun-tint"
                    }`}
                  >
                    <span>{rightItem}</span>
                    {isUsed && (
                      <span className="px-2.5 py-1 bg-sun border-2 border-ink rounded-full font-heading text-caption shrink-0">
                        Paired #{matchedLeftIndex + 1}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Instant Feedback Banner (leaf green or tangerine, never red) */}
      {hasSubmitted && isCorrect !== null && (
        <FeedbackBanner
          variant={isCorrect ? "correct" : "try_again"}
          message={question.explanation}
        />
      )}

      {/* Submit Button for Multiple Choice, True/False & Tap-to-Match */}
      {!hasSubmitted && question.type !== "number_entry" && (
        <Button
          type="button"
          variant="primary"
          size="main"
          disabled={
            question.type === "tap_to_match" ? !allTapPairsMatched : !selectedAnswer
          }
          onClick={() => handleSubmit()}
          icon={<ArrowRightIcon size={22} />}
          className={styles.action}
        >
          Check My Answer
        </Button>
      )}
    </Card>
  );
}
