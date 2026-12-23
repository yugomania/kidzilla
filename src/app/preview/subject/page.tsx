"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Mascot from "@/components/Mascot";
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
import styles from "@/app/child/subject/[subjectCode]/subject.module.css";
import { PREVIEW_LESSONS } from "../fixtures";

export default function PreviewSubjectPage() {
  const router = useRouter();
  const [subject, setSubject] = useState<"mathematics" | "english">("mathematics");
  const isMath = subject === "mathematics";

  const lessons = PREVIEW_LESSONS.filter((l) => l.subjectCode === subject);
  const trailNodes: TrailNode[] = lessons.map((lesson, idx) => ({
    id: lesson.id,
    label: lesson.title.split(" ").slice(0, 2).join(" "),
    state: lesson.completed ? "done" : idx === 1 ? "current" : "locked",
  }));
  const completedCount = lessons.filter((l) => l.completed).length;

  return (
    <div className={styles.shell} data-subject={subject}>
      <div className={styles.content}>
        <header className={styles.header}>
          <Link href="/preview/child-home">
            <Button variant="secondary" icon={<ArrowLeftIcon size={20} />}>
              Subjects Home
            </Button>
          </Link>

          <div className="flex flex-wrap gap-2">
            <Button
              variant={isMath ? "primary" : "secondary"}
              onClick={() => setSubject("mathematics")}
            >
              Number Workshop (Maths)
            </Button>
            <Button
              variant={!isMath ? "primary" : "secondary"}
              onClick={() => setSubject("english")}
            >
              Story Treehouse (English)
            </Button>
          </div>
        </header>

        <Card variant="cream" className={styles.banner}>
          <div className="flex items-center gap-4">
            <div className="w-14 h-14 rounded-md bg-paper border-2 border-ink flex items-center justify-center shrink-0">
              {isMath ? <MathWorkshopIcon size={32} /> : <StoryTreehouseIcon size={32} />}
            </div>
            <div>
              <h1 className="font-heading text-h1 text-ink">
                {isMath ? "Number Workshop" : "Story Treehouse"}
              </h1>
              <p className="font-body text-body text-ink">
                Grade 1 · {completedCount} of {lessons.length} lessons completed
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <SpeakerButton
              label="Read room greeting aloud"
              textToRead={`Welcome to the ${isMath ? "Number Workshop" : "Story Treehouse"}! Pick a lesson to begin.`}
            />
            <Mascot
              variant={isMath ? "dinosaur" : "owl"}
              className={styles.roomMascot}
              sizes="110px"
            />
          </div>
        </Card>

        <Card variant="cream" className={styles.trail}>
          <h2 className="font-heading text-h2 text-ink">Your Learning Trail</h2>
          <progress
            className={styles.progress}
            value={completedCount}
            max={Math.max(1, lessons.length)}
            aria-label="Room progress"
          />
          <ProgressTrail
            nodes={trailNodes}
            onNodeClick={() => router.push("/preview/lesson")}
          />
        </Card>

        <section className={styles.topics}>
          <div className={styles.topic}>
            <h2 className="font-heading text-h2 text-ink">Lessons</h2>
            <div className={styles.lessons}>
              {lessons.map((lesson) => (
                <Card key={lesson.id} variant="cream" className={styles.lesson}>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-heading text-caption text-ink-soft">
                        {lesson.topicTitle} · {lesson.durationLabel}
                      </p>
                      <h3 className="font-heading text-h2 text-ink">{lesson.title}</h3>
                    </div>
                    {lesson.completed && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-leaf border-2 border-ink font-heading text-caption text-ink shrink-0">
                        <CheckIcon size={16} /> Done
                      </span>
                    )}
                  </div>
                  <p className="font-body text-body text-ink-soft">{lesson.shortExplanation}</p>
                  <Link href="/preview/lesson">
                    <Button
                      variant="primary"
                      icon={<PlayIcon size={20} />}
                      className={styles.action}
                    >
                      {lesson.completed ? "Replay Lesson" : "Start Lesson"}
                    </Button>
                  </Link>
                </Card>
              ))}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
