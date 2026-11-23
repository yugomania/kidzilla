"use client";

import React, { useState } from "react";
import { CheckCircle2, XCircle, ArrowRight, ThumbsUp, ThumbsDown, Delete } from "lucide-react";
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

  return (
    <div className="w-full bg-white rounded-3xl p-5 shadow-lg border-2 border-slate-100 flex flex-col justify-between text-left">
      {/* Question Header & Counter */}
      <div>
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <span className="text-xs font-black uppercase tracking-wider px-3 py-1 bg-amber-100 text-amber-800 rounded-xl">
            Question {questionNumber} of {totalQuestions}
          </span>
          <span className="text-xs font-bold text-slate-400 capitalize">
            {question.type.replace("_", " ")}
          </span>
        </div>

        {/* Prompt */}
        <h3 className="text-xl font-black text-slate-800 mt-4 leading-snug">
          {question.prompt}
        </h3>

        {/* Answer Options according to question type */}
        <div className="mt-5">
          {/* 1. Multiple Choice */}
          {question.type === "multiple_choice" && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {question.options.map((opt, idx) => {
                const isSelected = selectedAnswer === opt;
                let btnStyle = "border-slate-200 bg-slate-50 text-slate-800 hover:bg-slate-100";
                if (hasSubmitted) {
                  if (opt === question.correctAnswer) {
                    btnStyle = "border-emerald-500 bg-emerald-50 text-emerald-800 font-black";
                  } else if (isSelected) {
                    btnStyle = "border-rose-400 bg-rose-50 text-rose-800";
                  }
                } else if (isSelected) {
                  btnStyle = "border-blue-600 bg-blue-50 text-blue-800 ring-2 ring-blue-300";
                }

                return (
                  <button
                    key={idx}
                    type="button"
                    disabled={hasSubmitted}
                    onClick={() => handleSelectOption(opt)}
                    className={`p-4 rounded-2xl border-2 font-bold text-lg flex items-center gap-3 transition-all cursor-pointer min-h-[64px] ${btnStyle}`}
                  >
                    <span className="w-8 h-8 rounded-xl bg-white/80 border border-slate-200 flex items-center justify-center text-xs font-black text-slate-600 shrink-0">
                      {String.fromCharCode(65 + idx)}
                    </span>
                    <span>{opt}</span>
                  </button>
                );
              })}
            </div>
          )}

          {/* 2. True / False */}
          {question.type === "true_false" && (
            <div className="grid grid-cols-2 gap-3.5">
              {[
                { label: "True", icon: ThumbsUp, color: "emerald" },
                { label: "False", icon: ThumbsDown, color: "rose" },
              ].map(({ label, icon: Icon, color }) => {
                const isSelected = selectedAnswer.toLowerCase() === label.toLowerCase();
                return (
                  <button
                    key={label}
                    type="button"
                    disabled={hasSubmitted}
                    onClick={() => {
                      setSelectedAnswer(label);
                    }}
                    className={`p-5 rounded-2xl border-2 font-black text-lg flex flex-col items-center justify-center gap-2 transition-all cursor-pointer min-h-[90px] ${
                      isSelected
                        ? color === "emerald"
                          ? "border-emerald-600 bg-emerald-50 text-emerald-800 ring-2 ring-emerald-300"
                          : "border-rose-600 bg-rose-50 text-rose-800 ring-2 ring-rose-300"
                        : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                    }`}
                  >
                    <Icon className="w-7 h-7" />
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>
          )}

          {/* 3. Number Entry (Child Touch Keypad) */}
          {question.type === "number_entry" && (
            <div className="flex flex-col items-center gap-3">
              <div className="w-full text-center py-3 px-4 bg-slate-50 border-2 border-slate-300 rounded-2xl text-3xl font-black tracking-widest text-blue-600 min-h-[58px] flex items-center justify-center">
                {numberInput || <span className="text-slate-300">_</span>}
              </div>

              {!hasSubmitted && (
                <div className="grid grid-cols-3 gap-2 w-full max-w-xs mt-1">
                  {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((digit) => (
                    <button
                      key={digit}
                      type="button"
                      onClick={() => handleNumberKey(digit)}
                      className="py-3 bg-white border-2 border-slate-200 hover:bg-slate-100 active:scale-95 text-xl font-black text-slate-800 rounded-xl shadow-xs min-h-[50px] cursor-pointer"
                    >
                      {digit}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={handleBackspace}
                    className="py-3 bg-slate-100 border-2 border-slate-200 hover:bg-slate-200 active:scale-95 text-slate-600 flex items-center justify-center rounded-xl min-h-[50px] cursor-pointer"
                    title="Backspace"
                  >
                    <Delete className="w-5 h-5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleNumberKey("0")}
                    className="py-3 bg-white border-2 border-slate-200 hover:bg-slate-100 active:scale-95 text-xl font-black text-slate-800 rounded-xl shadow-xs min-h-[50px] cursor-pointer"
                  >
                    0
                  </button>
                  <button
                    type="button"
                    disabled={!numberInput}
                    onClick={() => handleSubmit()}
                    className="py-3 bg-blue-600 hover:bg-blue-700 disabled:bg-slate-200 text-white font-black text-xs uppercase tracking-wider rounded-xl shadow-xs min-h-[50px] cursor-pointer"
                  >
                    Done
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Instant Feedback Banner */}
      {hasSubmitted && (
        <div
          className={`mt-5 p-4 rounded-2xl border-2 flex items-start gap-3 animate-fade-in ${
            isCorrect
              ? "bg-emerald-50 border-emerald-300 text-emerald-900"
              : "bg-amber-50 border-amber-300 text-amber-900"
          }`}
        >
          {isCorrect ? (
            <CheckCircle2 className="w-6 h-6 text-emerald-600 shrink-0 mt-0.5" />
          ) : (
            <XCircle className="w-6 h-6 text-amber-600 shrink-0 mt-0.5" />
          )}
          <div>
            <span className="font-black text-sm block">
              {isCorrect ? "Super Job! You got it right! ⭐" : "Good try! Here is how it works:"}
            </span>
            <p className="text-xs mt-0.5 text-slate-700">{question.explanation}</p>
          </div>
        </div>
      )}

      {/* Submit Button for Multiple Choice & True/False */}
      {!hasSubmitted && question.type !== "number_entry" && (
        <button
          type="button"
          disabled={!selectedAnswer}
          onClick={() => handleSubmit()}
          className="mt-6 w-full min-h-[52px] py-3.5 px-4 bg-blue-600 hover:bg-blue-700 disabled:bg-slate-200 disabled:text-slate-400 text-white font-black text-base rounded-2xl shadow-md shadow-blue-200 flex items-center justify-center gap-2 cursor-pointer transition-all"
        >
          <span>Check My Answer</span>
          <ArrowRight className="w-5 h-5" />
        </button>
      )}
    </div>
  );
}
