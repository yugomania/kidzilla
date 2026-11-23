"use client";

import React, { useState, useEffect } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, Play, Sparkles, BookOpen, Calculator, Award } from "lucide-react";
import type { ChildProfile } from "@/modules/identity";

interface LessonItem {
  id: string;
  title: string;
  shortExplanation: string;
  orderIndex: number;
  durationMinutes: number;
}

interface TopicGroup {
  id: string;
  title: string;
  description: string;
  lessons: LessonItem[];
}

// Fallback curated curriculum mapping matching seed data for instant evaluation
const CURRICULUM_DATA: Record<string, Record<string, TopicGroup[]>> = {
  mathematics: {
    grade_1: [
      {
        id: "t1",
        title: "Numbers 1 to 10",
        description: "Count objects and recognize numbers from 1 to 10.",
        lessons: [
          {
            id: "00000001-0000-0000-0000-000000000001",
            title: "Counting Objects from 1 to 10 (Sample)",
            shortExplanation:
              "We count things one by one: 1, 2, 3, 4, 5, 6, 7, 8, 9, 10! The last number tells us how many.",
            orderIndex: 1,
            durationMinutes: 4,
          },
        ],
      },
      {
        id: "t2",
        title: "Combining Sets",
        description: "Introduction to adding small numbers together.",
        lessons: [
          {
            id: "00000001-0000-0000-0000-000000000002",
            title: "Adding Small Sets of Objects (Sample)",
            shortExplanation: "When we put two groups together, we add them up!",
            orderIndex: 1,
            durationMinutes: 5,
          },
        ],
      },
    ],
    grade_2: [
      {
        id: "t5",
        title: "Tens and Units",
        description: "Understanding 2-digit numbers as groups of tens and ones.",
        lessons: [
          {
            id: "00000001-0000-0000-0000-000000000005",
            title: "Place Value: Tens and Ones (Sample)",
            shortExplanation: "In 24, 2 is tens (20) and 4 is ones (4).",
            orderIndex: 1,
            durationMinutes: 5,
          },
        ],
      },
    ],
    grade_3: [
      {
        id: "t9",
        title: "Understanding Multiplication",
        description: "Multiplication as repeated addition.",
        lessons: [
          {
            id: "00000001-0000-0000-0000-000000000009",
            title: "Multiplication as Equal Groups (Sample)",
            shortExplanation: "Multiplication is quick adding of equal groups: 3 × 4 = 12.",
            orderIndex: 1,
            durationMinutes: 6,
          },
        ],
      },
    ],
  },
  english: {
    grade_1: [
      {
        id: "t3",
        title: "Short Vowel Sounds",
        description: "Exploring the short vowel A sound in words.",
        lessons: [
          {
            id: "00000001-0000-0000-0000-000000000003",
            title: "The Short A Sound in CVC Words (Sample)",
            shortExplanation: "The letter A makes the /æ/ sound like in cat, mat, and apple.",
            orderIndex: 1,
            durationMinutes: 4,
          },
        ],
      },
      {
        id: "t4",
        title: "High-Frequency Words",
        description: "Learn to recognize sight words instantly.",
        lessons: [
          {
            id: "00000001-0000-0000-0000-000000000004",
            title: "Sight Words: The, Is, And (Sample)",
            shortExplanation: "Sight words are special words we learn to read right away with our eyes.",
            orderIndex: 1,
            durationMinutes: 4,
          },
        ],
      },
    ],
    grade_2: [
      {
        id: "t7",
        title: "Consonant Digraphs",
        description: "Mastering the sounds of sh and ch.",
        lessons: [
          {
            id: "00000001-0000-0000-0000-000000000007",
            title: "Consonant Digraphs: SH and CH (Sample)",
            shortExplanation: "S and H say /sh/ as in ship. C and H say /ch/ as in chop.",
            orderIndex: 1,
            durationMinutes: 4,
          },
        ],
      },
    ],
    grade_3: [
      {
        id: "t10",
        title: "Sentence Mechanics",
        description: "Capital letters and full stops.",
        lessons: [
          {
            id: "00000001-0000-0000-0000-000000000010",
            title: "Capital Letters and Full Stops (Sample)",
            shortExplanation: "Every good sentence begins with a capital letter and ends with a full stop.",
            orderIndex: 1,
            durationMinutes: 5,
          },
        ],
      },
    ],
  },
};

export default function SubjectLessonsPage() {
  const params = useParams();
  const router = useRouter();
  const subjectCode = (params.subjectCode as string) || "mathematics";

  const [activeChild, setActiveChild] = useState<ChildProfile | null>(null);

  useEffect(() => {
    const stored = localStorage.getItem("kidhubby_active_child");
    if (stored) {
      setActiveChild(JSON.parse(stored));
    } else {
      router.push("/family");
    }
  }, [router]);

  if (!activeChild) return null;

  const childGrade = activeChild.gradeLevel || "grade_1";
  const subjectGroups =
    CURRICULUM_DATA[subjectCode]?.[childGrade] ||
    CURRICULUM_DATA[subjectCode]?.grade_1 ||
    [];

  const isMath = subjectCode === "mathematics";

  return (
    <div className="flex flex-col flex-1 p-5 max-w-md mx-auto w-full justify-between min-h-screen text-center">
      <div>
        {/* Navigation Bar */}
        <header className="flex items-center justify-between py-3">
          <Link
            href="/child/home"
            className="p-2.5 bg-white border-2 border-slate-200 hover:bg-slate-50 text-slate-700 rounded-2xl flex items-center gap-1.5 text-xs font-black transition-all shadow-xs"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Quests</span>
          </Link>

          <div className="flex items-center gap-2">
            <span className="text-xs font-black uppercase tracking-wider px-2.5 py-1 bg-amber-100 text-amber-800 rounded-xl">
              {childGrade.replace("_", " ")}
            </span>
          </div>
        </header>

        {/* Subject Header Banner */}
        <div
          className={`p-6 rounded-3xl my-3 text-white text-left shadow-xl ${
            isMath
              ? "bg-gradient-to-r from-blue-600 to-indigo-600 shadow-blue-200"
              : "bg-gradient-to-r from-emerald-600 to-teal-600 shadow-emerald-200"
          }`}
        >
          <div className="flex items-center gap-3">
            <div className="p-3 bg-white/20 rounded-2xl backdrop-blur-xs">
              {isMath ? (
                <Calculator className="w-8 h-8 text-white" />
              ) : (
                <BookOpen className="w-8 h-8 text-white" />
              )}
            </div>
            <div>
              <h1 className="text-2xl font-black capitalize">
                {subjectCode === "mathematics" ? "Mathematics" : "English"}
              </h1>
              <p className="text-xs text-white/80 font-medium mt-0.5">
                Pick a lesson below to start your adventure!
              </p>
            </div>
          </div>
        </div>

        {/* Topics & Lessons List */}
        <section className="my-6 space-y-6 text-left">
          {subjectGroups.map((group) => (
            <div key={group.id} className="space-y-3">
              <div className="px-1">
                <h2 className="text-sm font-black text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 text-amber-500" />
                  {group.title}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">{group.description}</p>
              </div>

              <div className="space-y-3">
                {group.lessons.map((lesson) => (
                  <div
                    key={lesson.id}
                    className="p-4 bg-white border-2 border-slate-200 hover:border-blue-300 rounded-3xl shadow-sm transition-all flex flex-col justify-between gap-3"
                  >
                    <div>
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-black uppercase tracking-wider px-2 py-0.5 bg-blue-50 text-blue-700 rounded-md">
                          Lesson {lesson.orderIndex}
                        </span>
                        <span className="text-[11px] text-slate-400 font-bold flex items-center gap-1">
                          <Award className="w-3.5 h-3.5 text-amber-500" />
                          Complete Loop
                        </span>
                      </div>
                      <h3 className="text-base font-black text-slate-800 mt-2">
                        {lesson.title}
                      </h3>
                      <p className="text-xs text-slate-600 mt-1 line-clamp-2">
                        {lesson.shortExplanation}
                      </p>
                    </div>

                    <Link
                      href={`/child/lesson/${lesson.id}`}
                      className="w-full min-h-[46px] py-2.5 px-4 bg-blue-600 hover:bg-blue-700 active:scale-98 text-white font-black text-sm rounded-2xl shadow-md shadow-blue-200 flex items-center justify-center gap-2 transition-all cursor-pointer"
                    >
                      <Play className="w-4 h-4 fill-white" />
                      Start Lesson
                    </Link>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </section>
      </div>

      <footer className="pb-3 text-center">
        <p className="text-[11px] text-slate-400">
          Universal Learning Framework • Hand-Vetted Lessons
        </p>
      </footer>
    </div>
  );
}
