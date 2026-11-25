"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AVATAR_PALETTE_OPTIONS,
  Button,
  Card,
  SpeakerButton,
} from "@/components/design";
import { IllustrationPlaceholder, LockIcon } from "@/components/icons";
import ParentGateModal from "@/components/ParentGateModal";
import { createClient } from "@/lib/supabase/client";
import {
  canAccessChildProfile,
  defaultWorkingLevels,
  type ChildProfile,
} from "@/modules/identity";
import type { GradeLevel } from "@/types/database.types";

const ACTIVE_CHILD_COOKIE = "kidhubby_active_child_id";

function getCookieValue(name: string): string | null {
  const prefix = `${name}=`;
  const parts = document.cookie.split(";");
  for (const part of parts) {
    const trimmed = part.trim();
    if (trimmed.startsWith(prefix)) {
      return decodeURIComponent(trimmed.slice(prefix.length));
    }
  }
  return null;
}

function clearActiveChildSelection() {
  document.cookie = `${ACTIVE_CHILD_COOKIE}=; path=/; max-age=0; SameSite=Lax`;
  localStorage.removeItem(ACTIVE_CHILD_COOKIE);
}

function formatGradeLabel(grade: GradeLevel): string {
  return grade.replace("_", " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

export default function ChildHomePage() {
  const router = useRouter();
  const [activeChild, setActiveChild] = useState<ChildProfile | null>(null);
  const [isGateOpen, setIsGateOpen] = useState(false);

  useEffect(() => {
    async function loadVerifiedChild() {
      const supabase = createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!user) {
        router.replace("/auth/login");
        return;
      }

      const selectedId =
        getCookieValue(ACTIVE_CHILD_COOKIE) || localStorage.getItem(ACTIVE_CHILD_COOKIE);

      if (!selectedId) {
        router.replace("/family");
        return;
      }

      // RLS + explicit parent_id check ensure child belongs to the logged-in parent
      const { data: childRow } = await supabase
        .from("children")
        .select("*")
        .eq("id", selectedId)
        .eq("parent_id", user.id)
        .maybeSingle();

      if (!childRow || !canAccessChildProfile({ parentId: childRow.parent_id }, user.id)) {
        clearActiveChildSelection();
        router.replace("/family");
        return;
      }

      const schoolGrade = childRow.grade_level as GradeLevel;
      const defaults = defaultWorkingLevels(schoolGrade);

      const { data: subjectLevels } = await supabase
        .from("child_subject_levels")
        .select("subject_code, working_level")
        .eq("child_id", childRow.id);

      let englishLevel = defaults.english;
      let mathLevel = defaults.mathematics;
      for (const row of subjectLevels ?? []) {
        if (row.subject_code === "english") {
          englishLevel = row.working_level as GradeLevel;
        } else if (row.subject_code === "mathematics") {
          mathLevel = row.working_level as GradeLevel;
        }
      }

      setActiveChild({
        id: childRow.id as string,
        parentId: childRow.parent_id as string,
        firstName: childRow.first_name as string,
        avatar: childRow.avatar as string,
        gradeLevel: schoolGrade,
        englishLevel,
        mathLevel,
        dailyTimeLimitMinutes: childRow.daily_time_limit_minutes as number,
        createdAt: childRow.created_at as string,
        updatedAt: childRow.updated_at as string,
      });
    }

    loadVerifiedChild();
  }, [router]);

  if (!activeChild) {
    return (
      <div className="flex flex-1 items-center justify-center p-6 bg-cream font-heading text-h2 text-ink">
        Opening your space...
      </div>
    );
  }

  const avatarOption =
    AVATAR_PALETTE_OPTIONS.find((a) => a.id === activeChild.avatar) || AVATAR_PALETTE_OPTIONS[0];
  const density = activeChild.gradeLevel === "grade_1" ? "early" : "standard";

  const handleExitSuccess = () => {
    setIsGateOpen(false);
    clearActiveChildSelection();
    router.push("/family");
  };

  return (
    <div
      data-density={density}
      className="flex flex-col flex-1 p-5 w-full justify-between min-h-screen bg-treehouse-pattern"
    >
      <div className="space-y-6">
        {/* Child Header & Parent Gate Exit */}
        <header className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex items-center gap-3">
            <div className="w-16 h-16 bg-sun-tint rounded-md border-3 border-ink shadow-sm flex items-center justify-center shrink-0">
              {avatarOption.svg(true)}
            </div>
            <div>
              <span className="font-body text-caption text-ink-soft block">Hi there,</span>
              <h1 className="font-heading text-h1 text-ink leading-tight">
                {activeChild.firstName}!
              </h1>
            </div>
          </div>

          <Button
            type="button"
            variant="secondary"
            onClick={() => setIsGateOpen(true)}
            icon={<LockIcon size={20} />}
          >
            Parents
          </Button>
        </header>

        {/* Placeholder Child Home Card */}
        <Card variant="sun-tint" className="space-y-5">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-2">
              <span className="inline-block px-3 py-1 bg-cream border-2 border-ink rounded-full font-heading text-caption text-ink">
                {formatGradeLabel(activeChild.gradeLevel)} • {activeChild.dailyTimeLimitMinutes} min
                daily limit
              </span>
              <h2 className="font-heading text-h2 text-ink">Lessons are coming soon!</h2>
            </div>

            <SpeakerButton
              label="Read greeting aloud"
              textToRead={`Hi ${activeChild.firstName}! Welcome to KidHubby. Your English and Maths lessons are coming soon!`}
            />
          </div>

          <IllustrationPlaceholder label="Treehouse Learning Space" />

          <p className="font-body text-lesson text-ink max-w-[60ch]">
            Your profile is all set up, {activeChild.firstName}. Guided lessons will appear right
            here soon.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="p-4 bg-coral-tint border-3 border-ink rounded-md">
              <span className="block font-heading text-caption uppercase text-ink-soft">
                Mathematics Level
              </span>
              <span className="font-heading text-h2 text-ink">
                {formatGradeLabel(activeChild.mathLevel)}
              </span>
            </div>

            <div className="p-4 bg-teal-tint border-3 border-ink rounded-md">
              <span className="block font-heading text-caption uppercase text-ink-soft">
                English Level
              </span>
              <span className="font-heading text-h2 text-ink">
                {formatGradeLabel(activeChild.englishLevel)}
              </span>
            </div>
          </div>
        </Card>
      </div>

      <ParentGateModal
        isOpen={isGateOpen}
        onSuccess={handleExitSuccess}
        onCancel={() => setIsGateOpen(false)}
        title="Exit to Family Hub"
      />

      <footer className="pt-6 pb-2 text-center">
        <p className="font-body text-caption text-ink-soft">
          KidHubby Child Mode • Ask a grown-up to tap Parents to switch profiles
        </p>
      </footer>
    </div>
  );
}
