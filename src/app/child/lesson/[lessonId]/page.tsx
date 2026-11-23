"use client";

import React, { useState, useEffect } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  Play,
  CheckCircle2,
  Sparkles,
  BookOpen,
  HelpCircle,
  Award,
  Video,
} from "lucide-react";
import YouTubePlayer from "@/components/YouTubePlayer";
import QuestionCard from "@/components/QuestionCard";
import {
  type LessonStep,
  assertValidTransition,
} from "@/modules/sessions";
import { type Question } from "@/modules/assessment";
import { createTransitionEvent } from "@/modules/analytics";
import { createClient } from "@/lib/supabase/client";
import type { ChildProfile } from "@/modules/identity";

interface LessonData {
  id: string;
  title: string;
  shortExplanation: string;
  primaryYoutubeId: string;
  fallbackYoutubeId: string;
  objectives: string[];
  practiceQuestions: Question[];
  assignmentQuestions: Question[];
}

// Sample Seed Lesson Data (matches seed.sql Lesson 1)
const SAMPLE_LESSON_1: LessonData = {
  id: "00000001-0000-0000-0000-000000000001",
  title: "Counting Objects from 1 to 10 (Sample)",
  shortExplanation:
    "We count things one by one: 1, 2, 3, 4, 5, 6, 7, 8, 9, 10! The last number we say tells us how many items there are in total.",
  primaryYoutubeId: "DR-cfDsHCGA",
  fallbackYoutubeId: "1dkPouLWCyc",
  objectives: [
    "Count objects accurately from 1 to 10 without skipping",
    "Match spoken numbers and written numerals to quantities",
  ],
  practiceQuestions: [
    {
      id: "q-p-1",
      lessonId: "00000001-0000-0000-0000-000000000001",
      type: "multiple_choice",
      prompt: "How many apples are here? 🍎 🍎 🍎",
      options: ["2", "3", "4", "5"],
      correctAnswer: "3",
      explanation: "Let us count together: one, two, three apples!",
      isAssignment: false,
      orderIndex: 1,
    },
    {
      id: "q-p-2",
      lessonId: "00000001-0000-0000-0000-000000000001",
      type: "true_false",
      prompt: "The number that comes right after 4 is 5.",
      options: ["True", "False"],
      correctAnswer: "True",
      explanation: "Yes! When counting up: 1, 2, 3, 4, 5.",
      isAssignment: false,
      orderIndex: 2,
    },
    {
      id: "q-p-3",
      lessonId: "00000001-0000-0000-0000-000000000001",
      type: "number_entry",
      prompt: "Count the stars: ⭐ ⭐ ⭐ ⭐. Type the number:",
      options: [],
      correctAnswer: "4",
      explanation: "There are 4 bright stars: 1, 2, 3, 4!",
      isAssignment: false,
      orderIndex: 3,
    },
  ],
  assignmentQuestions: [
    {
      id: "q-a-1",
      lessonId: "00000001-0000-0000-0000-000000000001",
      type: "multiple_choice",
      prompt: "Which number is bigger than 6?",
      options: ["2", "4", "5", "8"],
      correctAnswer: "8",
      explanation: "8 is greater than 6 because it comes after 6 when we count.",
      isAssignment: true,
      orderIndex: 1,
    },
    {
      id: "q-a-2",
      lessonId: "00000001-0000-0000-0000-000000000001",
      type: "true_false",
      prompt: "7 is smaller than 3.",
      options: ["True", "False"],
      correctAnswer: "False",
      explanation: "7 is bigger than 3! 3 comes earlier when counting.",
      isAssignment: true,
      orderIndex: 2,
    },
    {
      id: "q-a-3",
      lessonId: "00000001-0000-0000-0000-000000000001",
      type: "number_entry",
      prompt: "Type the number that comes before 7:",
      options: [],
      correctAnswer: "6",
      explanation: "6 comes right before 7 (1, 2, 3, 4, 5, 6, 7).",
      isAssignment: true,
      orderIndex: 3,
    },
  ],
};

const STEP_LABELS: Record<LessonStep, { title: string; stepNumber: number }> = {
  not_started: { title: "Overview", stepNumber: 1 },
  watching: { title: "Watch Video", stepNumber: 2 },
  explained: { title: "Lesson Key", stepNumber: 3 },
  practising: { title: "Practice", stepNumber: 4 },
  assignment: { title: "Assignment", stepNumber: 5 },
  completed: { title: "Super Star!", stepNumber: 6 },
};

export default function LessonPlayerPage() {
  const params = useParams();
  const router = useRouter();
  const lessonId = (params.lessonId as string) || SAMPLE_LESSON_1.id;

  const [activeChild, setActiveChild] = useState<ChildProfile | null>(null);
  const [currentStep, setCurrentStep] = useState<LessonStep>("not_started");
  const [currentQuestionIndex, setCurrentQuestionIndex] = useState(0);
  const [assignmentScore, setAssignmentScore] = useState(0);

  useEffect(() => {
    const stored = localStorage.getItem("kidhubby_active_child");
    if (stored) {
      setActiveChild(JSON.parse(stored));
    } else {
      router.push("/family");
    }
  }, [router]);

  // Record append-only learning event
  const logLearningEvent = async (fromStep: LessonStep, toStep: LessonStep) => {
    if (!activeChild) return;
    const event = createTransitionEvent(activeChild.id, lessonId, fromStep, toStep);

    // Save to local append-only event log
    const existingEvents = JSON.parse(
      localStorage.getItem(`kidhubby_events_${activeChild.id}`) || "[]"
    );
    existingEvents.push(event);
    localStorage.setItem(`kidhubby_events_${activeChild.id}`, JSON.stringify(existingEvents));

    // Persist to Supabase learning_events table
    try {
      const supabase = createClient();
      await supabase.from("learning_events").insert({
        child_id: activeChild.id,
        lesson_id: lessonId,
        event_type: "step_transition",
        payload: { fromStep, toStep, timestamp: new Date().toISOString() },
      });
    } catch {
      // Local fallback
    }
  };

  const handleTransition = async (nextStep: LessonStep) => {
    try {
      assertValidTransition(currentStep, nextStep);
      await logLearningEvent(currentStep, nextStep);
      setCurrentStep(nextStep);
      setCurrentQuestionIndex(0);
    } catch (err) {
      console.error("Illegal transition blocked:", err);
    }
  };

  if (!activeChild) return null;

  const lesson = SAMPLE_LESSON_1;

  return (
    <div className="flex flex-col flex-1 p-5 max-w-md mx-auto w-full justify-between min-h-screen text-center bg-slate-50">
      {/* Top Header & State Progress Bar */}
      <div>
        <header className="flex items-center justify-between pb-3">
          <Link
            href="/child/home"
            className="p-2.5 bg-white border-2 border-slate-200 hover:bg-slate-50 text-slate-700 rounded-2xl flex items-center gap-1.5 text-xs font-black transition-all shadow-xs"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Quests</span>
          </Link>

          <div className="text-right">
            <span className="text-xs font-black text-slate-800">
              {STEP_LABELS[currentStep].title}
            </span>
            <div className="text-[10px] text-slate-400 font-bold">
              Step {STEP_LABELS[currentStep].stepNumber} of 6
            </div>
          </div>
        </header>

        {/* State Machine Step Progress Indicators */}
        <div className="grid grid-cols-6 gap-1.5 my-3">
          {(
            [
              "not_started",
              "watching",
              "explained",
              "practising",
              "assignment",
              "completed",
            ] as LessonStep[]
          ).map((step, idx) => {
            const currentIdx = STEP_LABELS[currentStep].stepNumber - 1;
            const isDone = idx < currentIdx;
            const isCurrent = idx === currentIdx;

            return (
              <div
                key={step}
                className={`h-2 rounded-full transition-all ${
                  isDone
                    ? "bg-emerald-500"
                    : isCurrent
                      ? "bg-blue-600 ring-2 ring-blue-300"
                      : "bg-slate-200"
                }`}
              />
            );
          })}
        </div>

        {/* ========================================================================= */}
        {/* STEP 1: NOT STARTED (Overview) */}
        {/* ========================================================================= */}
        {currentStep === "not_started" && (
          <div className="bg-white rounded-3xl p-6 shadow-md border-2 border-slate-100 text-left my-4 space-y-4">
            <div>
              <span className="text-xs font-black uppercase tracking-wider px-2.5 py-1 bg-blue-100 text-blue-700 rounded-lg">
                Grade 1 Math Quest
              </span>
              <h1 className="text-2xl font-black text-slate-800 mt-2">{lesson.title}</h1>
            </div>

            <div className="p-4 bg-blue-50 border border-blue-200 rounded-2xl text-xs text-blue-900">
              <span className="font-black block text-sm mb-1">What you will learn today:</span>
              <ul className="list-disc pl-4 space-y-1 font-medium">
                {lesson.objectives.map((obj, i) => (
                  <li key={i}>{obj}</li>
                ))}
              </ul>
            </div>

            <button
              type="button"
              onClick={() => handleTransition("watching")}
              className="w-full min-h-[54px] py-3.5 px-6 bg-blue-600 hover:bg-blue-700 text-white font-black text-base rounded-2xl shadow-lg shadow-blue-200 flex items-center justify-center gap-2 cursor-pointer transition-all"
            >
              <Play className="w-5 h-5 fill-white" />
              <span>Start Quest & Watch Video</span>
            </button>
          </div>
        )}

        {/* ========================================================================= */}
        {/* STEP 2: WATCHING (Approved YouTube Video Player) */}
        {/* ========================================================================= */}
        {currentStep === "watching" && (
          <div className="my-4 space-y-4 text-left">
            <div className="bg-white rounded-3xl p-4 shadow-md border-2 border-slate-100">
              <div className="flex items-center gap-2 mb-3">
                <Video className="w-5 h-5 text-blue-600" />
                <h2 className="text-base font-black text-slate-800">Approved Lesson Video</h2>
              </div>
              <YouTubePlayer
                primaryVideoId={lesson.primaryYoutubeId}
                fallbackVideoId={lesson.fallbackYoutubeId}
                title={lesson.title}
                onVideoEnd={() => {}}
              />
            </div>

            <button
              type="button"
              onClick={() => handleTransition("explained")}
              className="w-full min-h-[54px] py-3.5 px-6 bg-emerald-600 hover:bg-emerald-700 text-white font-black text-base rounded-2xl shadow-lg shadow-emerald-200 flex items-center justify-center gap-2 cursor-pointer transition-all"
            >
              <span>I Finished Watching! Read Lesson Key</span>
              <ArrowRight className="w-5 h-5" />
            </button>
          </div>
        )}

        {/* ========================================================================= */}
        {/* STEP 3: EXPLAINED (Static Lesson Text) */}
        {/* ========================================================================= */}
        {currentStep === "explained" && (
          <div className="bg-white rounded-3xl p-6 shadow-md border-2 border-slate-100 text-left my-4 space-y-5">
            <div className="flex items-center gap-2 text-slate-800">
              <div className="p-2.5 bg-amber-100 text-amber-700 rounded-2xl">
                <BookOpen className="w-6 h-6" />
              </div>
              <div>
                <h2 className="text-lg font-black">Simple Explanation</h2>
                <p className="text-xs text-slate-400">Remember this super rule!</p>
              </div>
            </div>

            <div className="p-5 bg-amber-50/80 border-2 border-amber-200 rounded-3xl text-slate-800">
              <p className="text-base font-bold leading-relaxed">{lesson.shortExplanation}</p>
            </div>

            <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-2xl flex items-center gap-2 text-xs text-slate-500 font-medium">
              <HelpCircle className="w-4 h-4 text-blue-600 shrink-0" />
              <span>AI Tutor hint chips will unlock here in Milestone 5!</span>
            </div>

            <button
              type="button"
              onClick={() => handleTransition("practising")}
              className="w-full min-h-[54px] py-3.5 px-6 bg-blue-600 hover:bg-blue-700 text-white font-black text-base rounded-2xl shadow-lg shadow-blue-200 flex items-center justify-center gap-2 cursor-pointer transition-all"
            >
              <span>Start Practice Questions</span>
              <ArrowRight className="w-5 h-5" />
            </button>
          </div>
        )}

        {/* ========================================================================= */}
        {/* STEP 4: PRACTISING (Practice Questions with Instant Feedback) */}
        {/* ========================================================================= */}
        {currentStep === "practising" && (
          <div className="my-4 space-y-4">
            <QuestionCard
              key={lesson.practiceQuestions[currentQuestionIndex].id}
              question={lesson.practiceQuestions[currentQuestionIndex]}
              questionNumber={currentQuestionIndex + 1}
              totalQuestions={lesson.practiceQuestions.length}
              onAnswerSubmitted={() => {}}
            />

            <div className="flex gap-2">
              {currentQuestionIndex < lesson.practiceQuestions.length - 1 ? (
                <button
                  type="button"
                  onClick={() => setCurrentQuestionIndex((prev) => prev + 1)}
                  className="w-full min-h-[52px] py-3.5 px-4 bg-emerald-600 hover:bg-emerald-700 text-white font-black text-sm rounded-2xl shadow-md shadow-emerald-200 flex items-center justify-center gap-2 cursor-pointer"
                >
                  <span>Next Practice Question</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => handleTransition("assignment")}
                  className="w-full min-h-[54px] py-3.5 px-4 bg-indigo-600 hover:bg-indigo-700 text-white font-black text-base rounded-2xl shadow-lg shadow-indigo-200 flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Award className="w-5 h-5" />
                  <span>Practice Complete! Take Assignment</span>
                </button>
              )}
            </div>
          </div>
        )}

        {/* ========================================================================= */}
        {/* STEP 5: ASSIGNMENT (Scored Assignment) */}
        {/* ========================================================================= */}
        {currentStep === "assignment" && (
          <div className="my-4 space-y-4">
            <QuestionCard
              key={lesson.assignmentQuestions[currentQuestionIndex].id}
              question={lesson.assignmentQuestions[currentQuestionIndex]}
              questionNumber={currentQuestionIndex + 1}
              totalQuestions={lesson.assignmentQuestions.length}
              onAnswerSubmitted={(_, isCorrect) => {
                if (isCorrect) {
                  setAssignmentScore((prev) => prev + 1);
                }
              }}
            />

            <div className="flex gap-2">
              {currentQuestionIndex < lesson.assignmentQuestions.length - 1 ? (
                <button
                  type="button"
                  onClick={() => setCurrentQuestionIndex((prev) => prev + 1)}
                  className="w-full min-h-[52px] py-3.5 px-4 bg-indigo-600 hover:bg-indigo-700 text-white font-black text-sm rounded-2xl shadow-md shadow-indigo-200 flex items-center justify-center gap-2 cursor-pointer"
                >
                  <span>Next Assignment Question</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => handleTransition("completed")}
                  className="w-full min-h-[54px] py-3.5 px-4 bg-amber-500 hover:bg-amber-600 text-white font-black text-base rounded-2xl shadow-lg shadow-amber-200 flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Sparkles className="w-5 h-5" />
                  <span>Submit Assignment & Finish</span>
                </button>
              )}
            </div>
          </div>
        )}

        {/* ========================================================================= */}
        {/* STEP 6: COMPLETED (Celebration Screen) */}
        {/* ========================================================================= */}
        {currentStep === "completed" && (
          <div className="bg-white rounded-3xl p-6 shadow-xl border-2 border-slate-100 text-center my-4 space-y-5 animate-fade-in">
            <div className="w-20 h-20 bg-amber-400 rounded-3xl flex items-center justify-center mx-auto shadow-lg shadow-amber-200">
              <Sparkles className="w-12 h-12 text-slate-900 animate-spin" />
            </div>

            <div>
              <span className="text-xs font-black uppercase tracking-wider text-amber-600">
                Quest Completed!
              </span>
              <h2 className="text-2xl font-black text-slate-800 mt-1">
                Outstanding Job, {activeChild.firstName}! 🎉
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                You finished the complete teaching loop for {lesson.title}!
              </p>
            </div>

            {/* Stars & Points Badges */}
            <div className="grid grid-cols-2 gap-3">
              <div className="p-4 bg-amber-50 border-2 border-amber-200 rounded-2xl">
                <span className="text-2xl">⭐⭐⭐</span>
                <span className="block font-black text-slate-800 text-sm mt-1">
                  {assignmentScore} / {lesson.assignmentQuestions.length} Correct
                </span>
                <span className="text-[10px] text-slate-500 font-bold">Assignment Score</span>
              </div>

              <div className="p-4 bg-blue-50 border-2 border-blue-200 rounded-2xl">
                <span className="text-2xl">🏆</span>
                <span className="block font-black text-blue-700 text-sm mt-1">+50 Stars</span>
                <span className="text-[10px] text-slate-500 font-bold">Quest Reward</span>
              </div>
            </div>

            <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-2xl flex items-center justify-center gap-2 text-xs font-bold text-emerald-800">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              <span>Event recorded to append-only learning log</span>
            </div>

            <Link
              href="/child/home"
              className="w-full min-h-[54px] py-3.5 px-6 bg-blue-600 hover:bg-blue-700 text-white font-black text-base rounded-2xl shadow-lg shadow-blue-200 flex items-center justify-center gap-2 cursor-pointer transition-all block"
            >
              <span>Back to Quest Quarters</span>
            </Link>
          </div>
        )}
      </div>

      <footer className="pb-3 text-center">
        <p className="text-[11px] text-slate-400">
          KidHubby Lesson Loop Engine • Milestone 2 Part C
        </p>
      </footer>
    </div>
  );
}
