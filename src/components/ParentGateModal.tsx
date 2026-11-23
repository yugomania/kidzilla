"use client";

import React, { useState, useEffect } from "react";
import { Lock, RefreshCw, X } from "lucide-react";
import {
  generateParentGateChallenge,
  verifyParentGateResponse,
  type ParentGateChallenge,
} from "@/modules/identity";

interface ParentGateModalProps {
  isOpen: boolean;
  onSuccess: () => void;
  onCancel: () => void;
  title?: string;
}

export default function ParentGateModal({
  isOpen,
  onSuccess,
  onCancel,
  title = "Grown-Ups Only",
}: ParentGateModalProps) {
  const [challenge, setChallenge] = useState<ParentGateChallenge | null>(null);
  const [userAnswer, setUserAnswer] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  const refreshChallenge = () => {
    setChallenge(generateParentGateChallenge());
    setUserAnswer("");
    setErrorMsg("");
  };

  useEffect(() => {
    if (isOpen) {
      refreshChallenge();
    }
  }, [isOpen]);

  if (!isOpen || !challenge) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (verifyParentGateResponse(userAnswer, challenge.answer)) {
      onSuccess();
    } else {
      setErrorMsg("That wasn't quite right. Please try another problem.");
      refreshChallenge();
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fade-in">
      <div className="w-full max-w-sm bg-white rounded-3xl p-6 shadow-2xl border-2 border-slate-100 flex flex-col">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <div className="flex items-center gap-2 text-slate-800">
            <div className="p-2 bg-blue-100 text-blue-600 rounded-xl">
              <Lock className="w-5 h-5" />
            </div>
            <h2 className="text-lg font-extrabold">{title}</h2>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="p-2 text-slate-400 hover:text-slate-600 rounded-xl"
            aria-label="Close parent gate"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <p className="text-xs text-slate-500 mt-3">
          To exit Child Mode, please solve this math problem to prove you are an adult:
        </p>

        <form onSubmit={handleSubmit} className="mt-4 flex flex-col gap-4">
          <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 text-center">
            <span className="text-2xl font-black text-slate-800 tracking-wider">
              {challenge.question}
            </span>
            <button
              type="button"
              onClick={refreshChallenge}
              className="mt-2 text-xs text-blue-600 hover:text-blue-800 flex items-center justify-center gap-1 mx-auto"
            >
              <RefreshCw className="w-3 h-3" /> New question
            </button>
          </div>

          <input
            type="number"
            inputMode="numeric"
            pattern="[0-9]*"
            value={userAnswer}
            onChange={(e) => {
              setUserAnswer(e.target.value);
              setErrorMsg("");
            }}
            placeholder="Enter answer"
            className="w-full text-center text-xl font-bold py-3.5 px-4 bg-white border-2 border-slate-300 rounded-2xl focus:border-blue-600 focus:outline-none min-h-[52px]"
            autoFocus
          />

          {errorMsg && (
            <p className="text-xs text-rose-600 font-semibold text-center">{errorMsg}</p>
          )}

          <div className="flex gap-2">
            <button
              type="button"
              onClick={onCancel}
              className="flex-1 py-3 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl text-sm min-h-[48px]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!userAnswer.trim()}
              className="flex-1 py-3 bg-blue-600 hover:bg-blue-700 disabled:bg-blue-300 text-white font-bold rounded-xl text-sm min-h-[48px] shadow-md shadow-blue-200"
            >
              Unlock
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
