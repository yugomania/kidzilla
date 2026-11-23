"use client";

import React, { useState } from "react";
import { X, Check } from "lucide-react";
import {
  AVATAR_OPTIONS,
  type ChildProfile,
  type CreateChildInput,
  validateChildInput,
} from "@/modules/identity";
import type { GradeLevel } from "@/types/database.types";

interface ChildFormModalProps {
  isOpen: boolean;
  initialChild?: ChildProfile | null;
  onSave: (data: Omit<CreateChildInput, "parentId">) => Promise<void> | void;
  onClose: () => void;
}

export default function ChildFormModal({
  isOpen,
  initialChild,
  onSave,
  onClose,
}: ChildFormModalProps) {
  const [firstName, setFirstName] = useState(initialChild?.firstName || "");
  const [avatar, setAvatar] = useState(initialChild?.avatar || AVATAR_OPTIONS[0].id);
  const [gradeLevel, setGradeLevel] = useState<GradeLevel>(
    initialChild?.gradeLevel || "grade_1"
  );
  const [dailyTimeLimitMinutes, setDailyTimeLimitMinutes] = useState(
    initialChild?.dailyTimeLimitMinutes || 20
  );
  const [errorMsg, setErrorMsg] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg("");

    try {
      validateChildInput({
        parentId: "placeholder",
        firstName,
        avatar,
        gradeLevel,
        dailyTimeLimitMinutes,
      });

      setIsSaving(true);
      await onSave({
        firstName: firstName.trim(),
        avatar,
        gradeLevel,
        dailyTimeLimitMinutes,
      });
      onClose();
    } catch (err: unknown) {
      if (err instanceof Error) {
        setErrorMsg(err.message);
      } else {
        setErrorMsg("Failed to save child profile.");
      }
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fade-in">
      <div className="w-full max-w-md bg-white rounded-3xl p-6 shadow-2xl border-2 border-slate-100 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <h2 className="text-xl font-black text-slate-800">
            {initialChild ? "Edit Child Profile" : "Add Child Profile"}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-slate-600 rounded-xl"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 flex flex-col gap-4 text-left">
          {/* First Name */}
          <div>
            <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
              Child&apos;s First Name (No Last Name)
            </label>
            <input
              type="text"
              value={firstName}
              onChange={(e) => setFirstName(e.target.value)}
              placeholder="e.g. Leo, Zara, David"
              maxLength={30}
              className="w-full py-3 px-4 bg-slate-50 border-2 border-slate-200 rounded-2xl focus:border-blue-600 focus:bg-white focus:outline-none font-bold text-slate-800 min-h-[48px]"
              required
            />
            <p className="text-[11px] text-slate-400 mt-1">
              Data minimisation: do not enter full names, email addresses, or personal info.
            </p>
          </div>

          {/* Avatar Picker */}
          <div>
            <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
              Choose Avatar
            </label>
            <div className="grid grid-cols-3 gap-2.5">
              {AVATAR_OPTIONS.map((av) => {
                const isSelected = avatar === av.id;
                return (
                  <button
                    key={av.id}
                    type="button"
                    onClick={() => setAvatar(av.id)}
                    className={`flex flex-col items-center p-3 rounded-2xl border-2 transition-all min-h-[64px] ${
                      isSelected
                        ? "border-blue-600 bg-blue-50 ring-2 ring-blue-300"
                        : "border-slate-200 bg-slate-50 hover:bg-slate-100"
                    }`}
                  >
                    <span className="text-3xl">{av.emoji}</span>
                    <span className="text-[11px] font-bold text-slate-700 mt-1 truncate w-full text-center">
                      {av.label.split(" ")[0]}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Grade Level Picker */}
          <div>
            <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
              Grade Level
            </label>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { code: "grade_1", label: "Grade 1", age: "Ages 5–6" },
                  { code: "grade_2", label: "Grade 2", age: "Ages 6–7" },
                  { code: "grade_3", label: "Grade 3", age: "Ages 7–8" },
                ] as const
              ).map((g) => {
                const isSelected = gradeLevel === g.code;
                return (
                  <button
                    key={g.code}
                    type="button"
                    onClick={() => setGradeLevel(g.code)}
                    className={`p-3 rounded-2xl border-2 text-center transition-all min-h-[56px] flex flex-col justify-center ${
                      isSelected
                        ? "border-blue-600 bg-blue-50 ring-2 ring-blue-300"
                        : "border-slate-200 bg-slate-50 hover:bg-slate-100"
                    }`}
                  >
                    <span className="font-extrabold text-sm text-slate-800">{g.label}</span>
                    <span className="text-[10px] text-slate-500 font-medium">{g.age}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Daily Limit Picker */}
          <div>
            <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
              Daily Time Limit
            </label>
            <div className="grid grid-cols-4 gap-2">
              {[15, 20, 30, 45].map((mins) => {
                const isSelected = dailyTimeLimitMinutes === mins;
                return (
                  <button
                    key={mins}
                    type="button"
                    onClick={() => setDailyTimeLimitMinutes(mins)}
                    className={`py-2.5 px-2 rounded-xl border-2 text-center transition-all min-h-[44px] font-bold text-xs ${
                      isSelected
                        ? "border-blue-600 bg-blue-600 text-white"
                        : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                    }`}
                  >
                    {mins} mins
                  </button>
                );
              })}
            </div>
          </div>

          {errorMsg && (
            <p className="text-xs text-rose-600 font-bold bg-rose-50 p-2.5 rounded-xl border border-rose-200">
              {errorMsg}
            </p>
          )}

          <div className="flex gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-3 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-2xl text-sm min-h-[48px]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="flex-1 py-3 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-2xl text-sm min-h-[48px] shadow-md shadow-blue-200 flex items-center justify-center gap-1.5"
            >
              <Check className="w-4 h-4" />
              {isSaving ? "Saving..." : initialChild ? "Update Profile" : "Add Child"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
