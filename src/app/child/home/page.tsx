"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AVATAR_PALETTE_OPTIONS,
  Button,
  Card,
  SpeakerButton,
  StarCounter,
  SubjectTile,
} from "@/components/design";
import { LockIcon, StarIcon } from "@/components/icons";
import ParentGateModal from "@/components/ParentGateModal";
import { createClient } from "@/lib/supabase/client";
import { fetchLessonsForChildSubject, type GradeLevel } from "@/modules/curriculum";
import { canAccessChildProfile, type ChildProfile } from "@/modules/identity";
import { syncChildRewards } from "@/modules/rewards";
import { checkChildDailyTimeLimit } from "@/modules/sessions";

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
  const [mathWorkingLevel, setMathWorkingLevel] = useState<GradeLevel>("grade_1");
  const [englishWorkingLevel, setEnglishWorkingLevel] = useState<GradeLevel>("grade_1");
  const [mathTotalCount, setMathTotalCount] = useState(1);
  const [englishTotalCount, setEnglishTotalCount] = useState(1);
  const [mathDoneCount, setMathDoneCount] = useState(0);
  const [englishDoneCount, setEnglishDoneCount] = useState(0);
  const [starsCount, setStarsCount] = useState(0);
  const [badgesCount, setBadgesCount] = useState(0);
  const [dailyLimitReached, setDailyLimitReached] = useState(false);
  const [isGateOpen, setIsGateOpen] = useState(false);

  useEffect(() => {
    async function loadChildHome() {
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

      const [mathResult, englishResult, eventsRes, rewardSummary, timeLimitStatus] =
        await Promise.all([
          fetchLessonsForChildSubject({
            supabase,
            childId: childRow.id as string,
            subjectCode: "mathematics",
            schoolGrade,
          }),
          fetchLessonsForChildSubject({
            supabase,
            childId: childRow.id as string,
            subjectCode: "english",
            schoolGrade,
          }),
          supabase
            .from("learning_events")
            .select("lesson_id, event_type, payload")
            .eq("child_id", childRow.id)
            .in("event_type", ["lesson_completed", "step_transition"]),
          syncChildRewards({
            supabase,
            childId: childRow.id as string,
          }),
          checkChildDailyTimeLimit({
            supabase,
            childId: childRow.id as string,
          }),
        ]);

      setMathWorkingLevel(mathResult.workingLevel);
      setEnglishWorkingLevel(englishResult.workingLevel);

      const mathLessonIds = new Set(mathResult.topics.flatMap((t) => t.lessons.map((l) => l.id)));
      const englishLessonIds = new Set(
        englishResult.topics.flatMap((t) => t.lessons.map((l) => l.id))
      );

      setMathTotalCount(Math.max(1, mathLessonIds.size));
      setEnglishTotalCount(Math.max(1, englishLessonIds.size));

      const completedLessonIds = new Set<string>();
      for (const ev of eventsRes.data ?? []) {
        const payload = (ev.payload ?? {}) as Record<string, unknown>;
        if (ev.event_type === "lesson_completed" || payload.toStep === "completed") {
          completedLessonIds.add(ev.lesson_id as string);
        }
      }

      let mathDone = 0;
      let englishDone = 0;
      for (const id of completedLessonIds) {
        if (mathLessonIds.has(id)) mathDone += 1;
        if (englishLessonIds.has(id)) englishDone += 1;
      }
      setMathDoneCount(mathDone);
      setEnglishDoneCount(englishDone);
      setStarsCount(rewardSummary.stars);
      setBadgesCount(rewardSummary.badges.length);
      setDailyLimitReached(timeLimitStatus.limitReached);

      setActiveChild({
        id: childRow.id as string,
        parentId: childRow.parent_id as string,
        firstName: childRow.first_name as string,
        avatar: childRow.avatar as string,
        gradeLevel: schoolGrade,
        englishLevel: englishResult.workingLevel,
        mathLevel: mathResult.workingLevel,
        dailyTimeLimitMinutes: childRow.daily_time_limit_minutes as number,
        createdAt: childRow.created_at as string,
        updatedAt: childRow.updated_at as string,
      });
    }

    loadChildHome();
  }, [router]);

  if (!activeChild) {
    return (
      <div className="flex flex-1 items-center justify-center p-6 bg-cream font-heading text-h2 text-ink">
        Opening your treehouse...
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
        {/* Top Child Bar */}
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

          <div className="flex flex-wrap items-center gap-3">
            <Link href="/child/stickers">
              <Button type="button" variant="primary" icon={<StarIcon size={20} />}>
                Stickers ({badgesCount})
              </Button>
            </Link>
            <StarCounter count={starsCount} />
            <Button
              type="button"
              variant="secondary"
              onClick={() => setIsGateOpen(true)}
              icon={<LockIcon size={20} />}
            >
              Parents
            </Button>
          </div>
        </header>

        {dailyLimitReached && (
          <Card variant="sun-tint" className="space-y-2">
            <h2 className="font-heading text-h2 text-ink">
              Great work today, see you tomorrow!
            </h2>
            <p className="font-body text-body text-ink max-w-[60ch]">
              You reached your {activeChild.dailyTimeLimitMinutes}-minute daily learning limit.
              Visit your Sticker Book or ask a grown-up if you need changes.
            </p>
          </Card>
        )}

        {/* Instructions Banner */}
        <Card variant="sun-tint" className="flex items-center justify-between gap-4">
          <div className="space-y-1">
            <span className="inline-block px-3 py-1 bg-cream border-2 border-ink rounded-full font-heading text-caption text-ink">
              Pick a room to learn
            </span>
            <h2 className="font-heading text-h2 text-ink">
              Choose Mathematics or English below
            </h2>
          </div>

          <SpeakerButton
            label="Read subject selection instructions aloud"
            textToRead={`Hi ${activeChild.firstName}! Tap Mathematics or English to pick a lesson.`}
          />
        </Card>

        {/* Large Visual SubjectTiles (driven by working level per subject) */}
        <section aria-label="Subjects" className="space-y-4">
          <SubjectTile
            subject="maths"
            title="Mathematics"
            roomName={`Number Workshop • ${formatGradeLabel(mathWorkingLevel)}`}
            completedNodesCount={mathDoneCount}
            totalNodesCount={mathTotalCount}
            onClick={() => router.push("/child/subject/mathematics")}
          />

          <SubjectTile
            subject="english"
            title="English"
            roomName={`Story Treehouse • ${formatGradeLabel(englishWorkingLevel)}`}
            completedNodesCount={englishDoneCount}
            totalNodesCount={englishTotalCount}
            onClick={() => router.push("/child/subject/english")}
          />
        </section>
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
