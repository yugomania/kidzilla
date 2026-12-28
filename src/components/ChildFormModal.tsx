"use client";

import React, { useEffect, useRef, useState } from "react";
import { useModalFocus } from "@/components/accessibility/useModalFocus";
import { AvatarPicker, Button, Card, FeedbackBanner } from "@/components/design";
import { CheckIcon, CloseIcon } from "@/components/icons";
import {
  defaultWorkingLevels,
  validateChildInput,
  type ChildProfile,
  type CreateChildInput,
} from "@/modules/identity";
import type { GradeLevel } from "@/types/database.types";

interface ChildFormModalProps {
  isOpen: boolean;
  initialChild?: ChildProfile | null;
  onSave: (
    data: Omit<CreateChildInput, "parentId"> & {
      englishLevel: GradeLevel;
      mathLevel: GradeLevel;
    }
  ) => Promise<void> | void;
  onClose: () => void;
}

const GRADE_OPTIONS: ReadonlyArray<{ code: GradeLevel; label: string; age: string }> = [
  { code: "grade_1", label: "Grade 1", age: "Ages 5–6" },
  { code: "grade_2", label: "Grade 2", age: "Ages 6–7" },
  { code: "grade_3", label: "Grade 3", age: "Ages 7–8" },
];

export default function ChildFormModal({
  isOpen,
  initialChild,
  onSave,
  onClose,
}: ChildFormModalProps) {
  const [firstName, setFirstName] = useState("");
  const [avatar, setAvatar] = useState("avatar_lion");
  const [gradeLevel, setGradeLevel] = useState<GradeLevel>("grade_1");
  const [englishLevel, setEnglishLevel] = useState<GradeLevel>("grade_1");
  const [mathLevel, setMathLevel] = useState<GradeLevel>("grade_1");
  const [englishCustomized, setEnglishCustomized] = useState(false);
  const [mathCustomized, setMathCustomized] = useState(false);
  const [dailyTimeLimitMinutes, setDailyTimeLimitMinutes] = useState(20);
  const [errorMsg, setErrorMsg] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const saveInFlight = useRef(false);
  const { dialogRef, onDialogKeyDown } = useModalFocus({
    open: isOpen, onClose, busy: isSaving,
    initialFocusSelector: "#child-first-name",
  });

  useEffect(() => {
    if (!isOpen) return;
    if (initialChild) {
      setFirstName(initialChild.firstName);
      setAvatar(initialChild.avatar);
      setGradeLevel(initialChild.gradeLevel);
      setEnglishLevel(initialChild.englishLevel);
      setMathLevel(initialChild.mathLevel);
      setEnglishCustomized(initialChild.englishLevel !== initialChild.gradeLevel);
      setMathCustomized(initialChild.mathLevel !== initialChild.gradeLevel);
      setDailyTimeLimitMinutes(initialChild.dailyTimeLimitMinutes);
    } else {
      const defaults = defaultWorkingLevels("grade_1");
      setFirstName("");
      setAvatar("avatar_lion");
      setGradeLevel("grade_1");
      setEnglishLevel(defaults.english);
      setMathLevel(defaults.mathematics);
      setEnglishCustomized(false);
      setMathCustomized(false);
      setDailyTimeLimitMinutes(20);
    }
    setErrorMsg("");
  }, [isOpen, initialChild]);

  if (!isOpen) return null;

  const handleGradeChange = (nextGrade: GradeLevel) => {
    setGradeLevel(nextGrade);
    const defaults = defaultWorkingLevels(nextGrade);
    if (!englishCustomized) {
      setEnglishLevel(defaults.english);
    }
    if (!mathCustomized) {
      setMathLevel(defaults.mathematics);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saveInFlight.current) return;
    setErrorMsg("");

    try {
      validateChildInput({
        parentId: "placeholder",
        firstName,
        avatar,
        gradeLevel,
        englishLevel,
        mathLevel,
        dailyTimeLimitMinutes,
      });

      saveInFlight.current = true;
      setIsSaving(true);
      await onSave({
        firstName: firstName.trim(),
        avatar,
        gradeLevel,
        englishLevel,
        mathLevel,
        dailyTimeLimitMinutes,
      });
      onClose();
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to save child profile.");
    } finally {
      saveInFlight.current = false;
      setIsSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-ink/60"
      ref={dialogRef}
      onKeyDown={onDialogKeyDown}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-labelledby="child-modal-title"
      aria-busy={isSaving}
    >
      <Card
        variant="paper"
        isParentMode
        className="w-full max-w-lg max-h-[92vh] overflow-y-auto space-y-4"
      >
        <div className="flex items-center justify-between pb-3 border-b-2 border-ink/20">
          <h2 id="child-modal-title" className="font-heading text-h2 text-ink">
            {initialChild ? "Edit Child Profile" : "Add Child Profile"}
          </h2>
          <Button
            type="button"
            variant="quiet"
            onClick={onClose}
            disabled={isSaving}
            aria-label="Close child profile modal"
            className="min-h-[48px] px-3"
          >
            <CloseIcon size={22} className="text-ink" />
          </Button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5">
          {/* First Name */}
          <div>
            <label
              htmlFor="child-first-name"
              className="block font-heading text-caption uppercase tracking-wider text-ink mb-1.5"
            >
              First Name (No Last Name or Email)
            </label>
            <input
              id="child-first-name"
              type="text"
              value={firstName}
              onChange={(e) => setFirstName(e.target.value)}
              placeholder="e.g. Chiamaka, Tariq"
              maxLength={30}
              required
              className="w-full px-4 py-3 bg-cream border-2 border-ink rounded-sm font-body text-body text-ink min-h-[48px] focus-ring"
            />
          </div>

          {/* Avatar Picker */}
          <div className="space-y-2">
            <span className="block font-heading text-caption uppercase tracking-wider text-ink">
              Choose Avatar
            </span>
            <AvatarPicker selectedId={avatar} onSelect={setAvatar} />
          </div>

          {/* School Grade */}
          <div className="space-y-2">
            <span className="block font-heading text-caption uppercase tracking-wider text-ink">
              School Grade
            </span>
            <div className="grid grid-cols-3 gap-2.5" role="group" aria-label="School grade">
              {GRADE_OPTIONS.map((g) => {
                const isSelected = gradeLevel === g.code;
                return (
                  <button
                    key={g.code}
                    type="button"
                    onClick={() => handleGradeChange(g.code)}
                    aria-pressed={isSelected}
                    className={`min-h-[56px] p-2.5 rounded-sm border-2 border-ink text-center focus-ring cursor-pointer ${
                      isSelected ? "bg-sun shadow-sm" : "bg-cream hover:bg-sun-tint"
                    }`}
                  >
                    <span className="block font-heading text-body text-ink leading-tight">
                      {g.label}
                    </span>
                    <span className="block font-body text-caption text-ink-soft">{g.age}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Per-Subject Working Levels (default to school grade) */}
          <div className="p-4 bg-cream border-2 border-ink rounded-sm space-y-4">
            <div>
              <span className="block font-heading text-caption uppercase tracking-wider text-ink">
                Working Level per Subject
              </span>
              <p className="font-body text-caption text-ink-soft">
                Defaults to school grade. Adjust if your child needs a different level in English or
                Mathematics.
              </p>
            </div>

            <div className="space-y-2">
              <span className="block font-heading text-caption text-ink">English Level</span>
              <div className="grid grid-cols-3 gap-2" role="group" aria-label="English working level">
                {GRADE_OPTIONS.map((g) => {
                  const isSelected = englishLevel === g.code;
                  return (
                    <button
                      key={`eng-${g.code}`}
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => {
                        setEnglishLevel(g.code);
                        setEnglishCustomized(true);
                      }}
                      className={`min-h-[48px] px-2 py-2 rounded-sm border-2 border-ink font-heading text-caption text-ink focus-ring cursor-pointer ${
                        isSelected ? "bg-teal shadow-sm" : "bg-paper hover:bg-teal-tint"
                      }`}
                    >
                      {g.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2">
              <span className="block font-heading text-caption text-ink">Mathematics Level</span>
              <div className="grid grid-cols-3 gap-2" role="group" aria-label="Mathematics working level">
                {GRADE_OPTIONS.map((g) => {
                  const isSelected = mathLevel === g.code;
                  return (
                    <button
                      key={`math-${g.code}`}
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => {
                        setMathLevel(g.code);
                        setMathCustomized(true);
                      }}
                      className={`min-h-[48px] px-2 py-2 rounded-sm border-2 border-ink font-heading text-caption text-ink focus-ring cursor-pointer ${
                        isSelected ? "bg-coral shadow-sm" : "bg-paper hover:bg-coral-tint"
                      }`}
                    >
                      {g.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Daily Time Limit */}
          <div className="space-y-2">
            <span className="block font-heading text-caption uppercase tracking-wider text-ink">
              Daily Time Limit
            </span>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2" role="group" aria-label="Daily time limit">
              {[15, 20, 30, 45].map((mins) => {
                const isSelected = dailyTimeLimitMinutes === mins;
                return (
                  <button
                    key={mins}
                    type="button"
                    onClick={() => setDailyTimeLimitMinutes(mins)}
                    aria-pressed={isSelected}
                    className={`min-h-[48px] px-2 py-2 rounded-sm border-2 border-ink font-heading text-caption text-ink focus-ring cursor-pointer ${
                      isSelected ? "bg-sun shadow-sm" : "bg-cream hover:bg-sun-tint"
                    }`}
                  >
                    {mins} min
                  </button>
                );
              })}
            </div>
          </div>

          {errorMsg && <FeedbackBanner variant="try_again" message={errorMsg} />}

          <div className="flex gap-3 pt-1">
            <Button type="button" variant="secondary" onClick={onClose} disabled={isSaving} className="flex-1">
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              disabled={isSaving}
              icon={<CheckIcon size={20} />}
              className="flex-1"
            >
              {isSaving ? "Saving..." : initialChild ? "Save Changes" : "Add Child"}
            </Button>
          </div>
        </form>
      </Card>
    </div>
  );
}
