"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import Mascot from "@/components/Mascot";
import styles from "./subject.module.css";
import { useParams, useRouter } from "next/navigation";
import {
  Button,
  Card,
  ProgressTrail,
  SpeakerButton,
  type TrailNode,
} from "@/components/design";
import {
  ArrowLeftIcon,
  CheckIcon,
  MathWorkshopIcon,
  PlayIcon,
  StoryTreehouseIcon,
} from "@/components/icons";
import {
  fetchLessonsForChildSubject,
  type GradeLevel,
  type SubjectCode,
  type TopicGroup,
} from "@/modules/curriculum";
import { canAccessChildProfile, type ChildProfile } from "@/modules/identity";
import { syncChildRewards } from "@/modules/rewards";
import { checkChildDailyTimeLimit } from "@/modules/sessions";
import DailyLimitScreen from "@/components/DailyLimitScreen";
import { createClient } from "@/lib/supabase/client";

function formatGradeLabel(grade: GradeLevel): string {
  return grade.replace("_", " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

export default function SubjectLessonsPage() {
  const params = useParams();
  const router = useRouter();
  const rawSubject = (params.subjectCode as string) || "mathematics";
  const subjectCode: SubjectCode = rawSubject === "english" ? "english" : "mathematics";
  const isMath = subjectCode === "mathematics";

  const [activeChild, setActiveChild] = useState<ChildProfile | null>(null);
  const [workingLevel, setWorkingLevel] = useState<GradeLevel>("grade_1");
  const [topicGroups, setTopicGroups] = useState<TopicGroup[]>([]);
  const [completedLessonIds, setCompletedLessonIds] = useState<Set<string>>(new Set());
  const [dailyLimitReached, setDailyLimitReached] = useState(false);
  const [starsCount, setStarsCount] = useState(0);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    async function loadSubjectPage() {
      setIsLoading(true);
      const supabase = createClient();

      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!user) {
        router.replace("/auth/login");
        return;
      }

      const activeRes = await fetch("/api/child/active-child", { cache: "no-store" });
      if (!activeRes.ok) {
        router.replace("/family");
        return;
      }

      const { child: childRow } = (await activeRes.json()) as {
        child?: {
          id: string;
          parent_id: string;
          first_name: string;
          avatar: string;
          grade_level: string;
          daily_time_limit_minutes: number;
          created_at: string;
          updated_at: string;
        };
      };

      if (!childRow || !canAccessChildProfile({ parentId: childRow.parent_id }, user.id)) {
        router.replace("/family");
        return;
      }

      const schoolGrade = childRow.grade_level as GradeLevel;
      const [{ workingLevel: resolvedLevel, topics }, { data: events }, limitStatus, rewards] =
        await Promise.all([
          fetchLessonsForChildSubject({
            supabase,
            childId: childRow.id as string,
            subjectCode,
            schoolGrade,
          }),
          supabase
            .from("learning_events")
            .select("lesson_id, event_type, payload")
            .eq("child_id", childRow.id)
            .in("event_type", ["lesson_completed", "step_transition"]),
          checkChildDailyTimeLimit({
            supabase,
            childId: childRow.id as string,
          }),
          syncChildRewards({
            supabase,
            childId: childRow.id as string,
          }),
        ]);

      setDailyLimitReached(limitStatus.limitReached);
      setStarsCount(rewards.stars);

      const doneIds = new Set<string>();
      for (const ev of events ?? []) {
        const payload = (ev.payload ?? {}) as Record<string, unknown>;
        if (ev.event_type === "lesson_completed" || payload.toStep === "completed") {
          doneIds.add(ev.lesson_id as string);
        }
      }

      setWorkingLevel(resolvedLevel);
      setTopicGroups(topics);
      setCompletedLessonIds(doneIds);
      setActiveChild({
        id: childRow.id as string,
        parentId: childRow.parent_id as string,
        firstName: childRow.first_name as string,
        avatar: childRow.avatar as string,
        gradeLevel: schoolGrade,
        englishLevel: resolvedLevel,
        mathLevel: resolvedLevel,
        dailyTimeLimitMinutes: childRow.daily_time_limit_minutes as number,
        createdAt: childRow.created_at as string,
        updatedAt: childRow.updated_at as string,
      });
      setIsLoading(false);
    }

    loadSubjectPage();
  }, [router, subjectCode]);

  if (!activeChild && isLoading) {
    return (
      <div className="flex flex-1 items-center justify-center p-6 bg-cream font-heading text-h2 text-ink">
        Loading lessons...
      </div>
    );
  }

  if (!activeChild) return null;

  if (dailyLimitReached) {
    return (
      <DailyLimitScreen
        childName={activeChild.firstName}
        dailyLimitMinutes={activeChild.dailyTimeLimitMinutes}
        starsCount={starsCount}
      />
    );
  }

  const density = activeChild.gradeLevel === "grade_1" ? "early" : "standard";
  const allLessons = topicGroups.flatMap((g) => g.lessons);
  const trailNodes: TrailNode[] = allLessons.map((lesson) => ({
    id: lesson.id,
    label: lesson.title.replace(" (Sample)", ""),
    state: completedLessonIds.has(lesson.id) ? "done" : "current",
  }));

  return (
    <div
      data-density={density}
      className={styles.shell} data-public-site data-subject={subjectCode}
    >
      <main className={styles.content}>
        {/* Top Bar */}
        <header className={styles.header}>
          <Link href="/child/home">
            <Button type="button" variant="secondary" icon={<ArrowLeftIcon size={20} />}>
              Subjects
            </Button>
          </Link>

          <span className="px-3.5 py-1.5 bg-sun-tint border-2 border-ink rounded-full font-heading text-caption text-ink">
            Working Level: {formatGradeLabel(workingLevel)}
          </span>
        </header>

        {/* Subject Banner */}
        <Card
          variant={isMath ? "coral-tint" : "teal-tint"}
          className={styles.banner}
        >
          <div className="flex items-center gap-4">
            <div
              className={`w-14 h-14 rounded-md border-3 border-ink flex items-center justify-center shrink-0 ${isMath ? "bg-coral" : "bg-teal"
                }`}
            >
              {isMath ? (
                <MathWorkshopIcon size={44} className="text-ink" />
              ) : (
                <StoryTreehouseIcon size={44} className="text-ink" />
              )}
            </div>
            <div>
              <span className="font-body text-caption text-ink-soft block">
                {isMath ? "Number Workshop" : "Story Treehouse"}
              </span>
              <h1 className="font-heading text-h1 text-ink leading-tight">
                {isMath ? "Mathematics" : "English"}
              </h1>
            </div>
          </div>

          <Mascot variant={isMath ? "dinosaur" : "owl"} className={styles.roomMascot} sizes="96px" />
          <SpeakerButton
            label="Read subject instructions aloud"
            textToRead={`Welcome to ${isMath ? "Mathematics" : "English"}, ${formatGradeLabel(workingLevel)}! Tap a lesson below to begin.`}
          />
        </Card>

        {topicGroups.length === 0 ? (
          <Card variant="sun-tint" className="space-y-2">
            <h2 className="font-heading text-h2 text-ink">No lessons ready yet</h2>
            <p className="font-body text-body text-ink">
              Lessons for {formatGradeLabel(workingLevel)} will appear here once published.
            </p>
          </Card>
        ) : (
          <>
            {/* Winding Learning Trail */}
            <Card variant="cream" className={styles.trail}>
              <h2 className="font-heading text-h2 text-ink">Your Learning Trail</h2>
              <p className="font-body text-body">{allLessons.filter(lesson => completedLessonIds.has(lesson.id)).length} of {allLessons.length} lessons completed</p>
              <progress className={styles.progress} aria-label="Subject lesson completion" value={allLessons.filter(lesson => completedLessonIds.has(lesson.id)).length} max={Math.max(1, allLessons.length)} />
              <ProgressTrail
                nodes={trailNodes}
                onNodeClick={(node) => router.push(`/child/lesson/${node.id}`)}
              />
            </Card>

            {/* Topics and Lessons List */}
            <section aria-label="Topics and lessons" className={styles.topics}>
              {topicGroups.map((group) => (
                <div key={group.id} className={styles.topic}>
                  <div className="space-y-1">
                    {group.strandTitle && (
                      <span className="font-body text-caption text-ink-soft block">
                        {group.strandTitle}
                      </span>
                    )}
                    <h2 className="font-heading text-h2 text-ink">{group.title}</h2>
                    {group.description && (
                      <p className="font-body text-body text-ink-soft max-w-[60ch]">
                        {group.description}
                      </p>
                    )}
                  </div>

                  <div className={styles.lessons}>
                    {group.lessons.map((lesson) => {
                      const isDone = completedLessonIds.has(lesson.id);
                      return (
                        <Card
                          key={lesson.id}
                          variant={isMath ? "coral-tint" : "teal-tint"}
                          className={styles.lesson}
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div className="space-y-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="px-2.5 py-1 bg-cream border-2 border-ink rounded-full font-heading text-caption text-ink">
                                  Lesson {lesson.orderIndex}
                                </span>
                                <span className="px-2.5 py-1 bg-sun-tint border-2 border-ink rounded-full font-heading text-caption text-ink">
                                  {lesson.durationMinutes} min
                                </span>
                                {isDone && (
                                  <span className="inline-flex items-center gap-1 px-2.5 py-1 bg-leaf border-2 border-ink rounded-full font-heading text-caption text-ink">
                                    <CheckIcon size={14} />
                                    Completed
                                  </span>
                                )}
                              </div>
                              <h3 className="font-heading text-h2 text-ink pt-1">
                                {lesson.title}
                              </h3>
                            </div>

                            <SpeakerButton
                              label={`Read ${lesson.title} summary aloud`}
                              textToRead={`${lesson.title}. ${lesson.shortExplanation}`}
                            />
                          </div>

                          <p className="font-body text-body text-ink max-w-[60ch]">
                            {lesson.shortExplanation}
                          </p>

                          <Link href={`/child/lesson/${lesson.id}`} className="block">
                            <Button
                              type="button"
                              variant={isMath ? "subject-math" : "subject-english"}
                              size="main"
                              icon={<PlayIcon size={20} />}
                              className={styles.action}
                            >
                              {isDone ? "Play Lesson Again" : "Start Lesson"}
                            </Button>
                          </Link>
                        </Card>
                      );
                    })}
                  </div>
                </div>
              ))}
            </section>
          </>
        )}
      </main>

      <footer className="pt-6 pb-2 text-center">
        <p className="font-body text-caption text-ink-soft">
          Kidzilla Guided Learning • Hand-Curated Lessons
        </p>
      </footer>
    </div>
  );
}
