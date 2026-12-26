"use client";

import React, { useState } from "react";
import Link from "next/link";
import Mascot from "@/components/Mascot";
import QuestionCard from "@/components/QuestionCard";
import { evaluateAnswer } from "@/modules/assessment";
import {
  Button,
  Card,
  SpeakerButton,
  StarCounter,
} from "@/components/design";
import { ArrowLeftIcon, ArrowRightIcon, CheckIcon, PlayIcon, StarIcon } from "@/components/icons";
import lessonStyles from "@/app/child/lesson/[lessonId]/lesson.module.css";
import owlStyles from "@/components/OwlTutor.module.css";
import { PREVIEW_LESSONS, PREVIEW_OWL_REPLIES, PREVIEW_QUESTIONS } from "../fixtures";

type LessonStep =
  | "not_started"
  | "watching"
  | "explained"
  | "practising"
  | "assignment"
  | "completed";

const STEPS: LessonStep[] = [
  "not_started",
  "watching",
  "explained",
  "practising",
  "assignment",
  "completed",
];

const STEP_LABELS: Record<LessonStep, string> = {
  not_started: "Lesson Preview",
  watching: "Watch Video",
  explained: "Lesson Key",
  practising: "Practice",
  assignment: "Assignment",
  completed: "Lesson Complete",
};

export default function PreviewLessonPage() {
  const lesson = PREVIEW_LESSONS[1];
  const [step, setStep] = useState<LessonStep>("not_started");
  const [owlMode, setOwlMode] = useState<"explain_simply" | "example" | null>(null);
  const [answered, setAnswered] = useState(false);

  const stepIndex = STEPS.indexOf(step);
  const practiceQ = PREVIEW_QUESTIONS[0];
  const assignmentQ = PREVIEW_QUESTIONS[2];

  const goNext = () => {
    setAnswered(false);
    if (stepIndex < STEPS.length - 1) {
      setStep(STEPS[stepIndex + 1]);
    }
  };

  return (
    <div className={lessonStyles.shell}>
      <div className="w-full max-w-[780px] mx-auto space-y-5">
        <header className={lessonStyles.header}>
          <Link href="/preview/subject">
            <Button variant="secondary" icon={<ArrowLeftIcon size={20} />}>
              Back to Room
            </Button>
          </Link>
          <span className="font-heading text-caption px-3 py-1 rounded-full bg-sun-tint border-2 border-ink">
            Step {stepIndex + 1} of {STEPS.length}: {STEP_LABELS[step]}
          </span>
          <StarCounter count={13} />
        </header>

        <div className={lessonStyles.steps} aria-label="Lesson progress steps">
          {STEPS.map((s, idx) => (
            <button
              key={s}
              type="button"
              onClick={() => {
                setAnswered(false);
                setStep(s);
              }}
              aria-label={`Jump to ${STEP_LABELS[s]}`}
              className={
                idx < stepIndex
                  ? lessonStyles.done
                  : idx === stepIndex
                    ? lessonStyles.current
                    : lessonStyles.future
              }
            />
          ))}
        </div>

        <Card variant="cream" className={lessonStyles.panel}>
          {step === "not_started" && (
            <div className={lessonStyles.stack}>
              <div className={lessonStyles.welcome}>
                <Mascot variant="dinosaur" className={lessonStyles.character} sizes="120px" />
                <div>
                  <p className="font-body text-caption text-ink-soft">{lesson.topicTitle}</p>
                  <h1 className="font-heading text-h1 text-ink">{lesson.title}</h1>
                </div>
              </div>
              <p className="font-body text-lesson text-ink">{lesson.shortExplanation}</p>
              <Button variant="primary" size="main" icon={<PlayIcon size={22} />} onClick={goNext} className={lessonStyles.action}>
                Start Watching
              </Button>
            </div>
          )}

          {step === "watching" && (
            <div className={lessonStyles.stack}>
              <div className="flex items-center justify-between gap-2">
                <h1 className="font-heading text-h1 text-ink">Watch the Lesson Video</h1>
                <SpeakerButton label="Read video step aloud" textToRead="Watch the short lesson video, then tap continue." />
              </div>
              <div className="aspect-video w-full rounded-md border-3 border-ink bg-sun-tint flex flex-col items-center justify-center p-6 text-center gap-3">
                <PlayIcon size={44} />
                <p className="font-heading text-h2 text-ink">Video Player Preview Placeholder</p>
                <p className="font-body text-caption text-ink-soft max-w-[44ch]">
                  Production uses YouTube IFrame Player API (`youtube-nocookie.com`) with approved
                  Made-for-Kids videos only. No external video is loaded in offline preview.
                </p>
              </div>
              <Button variant="primary" size="main" icon={<ArrowRightIcon size={22} />} onClick={goNext} className={lessonStyles.action}>
                I Finished Watching
              </Button>
            </div>
          )}

          {step === "explained" && (
            <div className={lessonStyles.stack}>
              <div className="flex items-center justify-between gap-2">
                <h1 className="font-heading text-h1 text-ink">Key Idea</h1>
                <SpeakerButton label="Read explanation aloud" textToRead={lesson.shortExplanation} />
              </div>
              <p className="font-body text-lesson text-ink max-w-[60ch]">{lesson.shortExplanation}</p>

              {/* Synthetic Owl Tutor preview using production OwlTutor.module.css */}
              <section className={owlStyles.panel} aria-label="Owl lesson help preview">
                <div className={owlStyles.intro}>
                  <Mascot variant="owl" className={owlStyles.owl} sizes="100px" />
                  <div>
                    <h2>Ask Owl (Synthetic Preview)</h2>
                    <p>Choose a way to learn this idea — no AI API call is made.</p>
                  </div>
                </div>
                <div className={owlStyles.actions}>
                  <button type="button" onClick={() => setOwlMode("explain_simply")}>
                    Explain simply
                  </button>
                  <button type="button" onClick={() => setOwlMode("example")}>
                    Show an example
                  </button>
                </div>
                {owlMode && (
                  <div className={owlStyles.answer}>
                    <p>{PREVIEW_OWL_REPLIES[owlMode]}</p>
                    <small>Synthetic lesson help · Source: preview fixture</small>
                    <SpeakerButton
                      label="Read Owl's explanation aloud"
                      textToRead={PREVIEW_OWL_REPLIES[owlMode]}
                    />
                  </div>
                )}
              </section>

              <Button variant="primary" size="main" icon={<ArrowRightIcon size={22} />} onClick={goNext} className={lessonStyles.action}>
                Go to Practice
              </Button>
            </div>
          )}

          {step === "practising" && (
            <div className={lessonStyles.stack}>
              <QuestionCard
                key={practiceQ.id}
                question={practiceQ}
                questionNumber={1}
                totalQuestions={1}
                onAnswerSubmitted={async (givenAnswer) => {
                  setAnswered(true);
                  return {
                    isCorrect: evaluateAnswer(
                      practiceQ.type,
                      givenAnswer,
                      practiceQ.correctAnswer
                    ),
                    explanation: practiceQ.explanation,
                  };
                }}
              />
              {answered && (
                <Button variant="primary" size="main" icon={<ArrowRightIcon size={22} />} onClick={goNext} className={lessonStyles.action}>
                  Continue to Assignment
                </Button>
              )}
            </div>
          )}

          {step === "assignment" && (
            <div className={lessonStyles.stack}>
              <QuestionCard
                key={assignmentQ.id}
                question={assignmentQ}
                questionNumber={1}
                totalQuestions={1}
                onAnswerSubmitted={async (givenAnswer) => {
                  setAnswered(true);
                  return {
                    isCorrect: evaluateAnswer(
                      assignmentQ.type,
                      givenAnswer,
                      assignmentQ.correctAnswer
                    ),
                    explanation: assignmentQ.explanation,
                  };
                }}
              />
              {answered && (
                <Button variant="primary" size="main" icon={<CheckIcon size={22} />} onClick={goNext} className={lessonStyles.action}>
                  Finish Lesson
                </Button>
              )}
            </div>
          )}

          {step === "completed" && (
            <div className="text-center space-y-5 py-4 flex flex-col items-center">
              <div className="w-20 h-20 rounded-full bg-sun border-3 border-ink flex items-center justify-center shadow-sm">
                <StarIcon size={40} className="fill-sun text-ink" />
              </div>
              <h1 className="font-heading text-display text-ink">Lesson Complete!</h1>
              <p className="font-body text-lesson text-ink max-w-[44ch]">
                You earned 3 stars and 30 points in this preview lesson.
              </p>
              <div className="flex flex-wrap gap-3 justify-center">
                <Button variant="secondary" onClick={() => setStep("not_started")}>
                  Replay Preview
                </Button>
                <Link href="/preview/rewards">
                  <Button variant="primary" icon={<StarIcon size={20} />}>
                    Open Sticker Book
                  </Button>
                </Link>
              </div>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
