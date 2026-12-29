import { describe, expect, it } from "vitest";
import {
  computeLessonProgression,
  formatGradeLevelLabel,
  getSubjectDisplayMeta,
  selectContinueLearningTarget,
  type LessonSummary,
} from "@/modules/curriculum";

function makeLesson(id: string, orderIndex: number, title = `Lesson ${orderIndex}`): LessonSummary {
  return {
    id,
    topicId: "topic-1",
    title,
    shortExplanation: `Explanation for ${title}`,
    orderIndex,
    durationMinutes: 4,
    isSample: false,
  };
}

describe("curriculum progression helpers", () => {
  const mathLessons = [
    makeLesson("m1", 1, "Counting 1 to 10"),
    makeLesson("m2", 2, "Adding Small Sets"),
    makeLesson("m3", 3, "Number Bonds to 5"),
  ];

  const englishLessons = [
    makeLesson("e1", 1, "Short A Words"),
    makeLesson("e2", 2, "Sight Words"),
  ];

  it("handles empty lesson lists cleanly", () => {
    expect(computeLessonProgression([], new Set())).toEqual([]);
    expect(
      selectContinueLearningTarget([
        {
          subjectCode: "mathematics",
          workingLevel: "grade_1",
          lessons: [],
          completedLessonIds: new Set(),
        },
      ])
    ).toBeNull();
  });

  it("marks only the first lesson available for a fresh learner", () => {
    const result = computeLessonProgression(mathLessons, []);
    expect(result.map((item) => [item.lesson.id, item.state, item.sequenceNumber])).toEqual([
      ["m1", "available", 1],
      ["m2", "locked", 2],
      ["m3", "locked", 3],
    ]);
  });

  it("advances availability sequentially as lessons are completed", () => {
    const result = computeLessonProgression(mathLessons, new Set(["m1"]));
    expect(result.map((item) => [item.lesson.id, item.state])).toEqual([
      ["m1", "completed"],
      ["m2", "available"],
      ["m3", "locked"],
    ]);
  });

  it("handles out-of-order completion without unlocking past the first gap", () => {
    const result = computeLessonProgression(mathLessons, ["m2"]);
    expect(result.map((item) => [item.lesson.id, item.state])).toEqual([
      ["m1", "available"],
      ["m2", "completed"],
      ["m3", "locked"],
    ]);
  });

  it("marks all lessons completed and returns null continue target when finished", () => {
    const result = computeLessonProgression(mathLessons, ["m1", "m2", "m3"]);
    expect(result.every((item) => item.state === "completed")).toBe(true);

    expect(
      selectContinueLearningTarget([
        {
          subjectCode: "mathematics",
          workingLevel: "grade_1",
          lessons: mathLessons,
          completedLessonIds: new Set(["m1", "m2", "m3"]),
        },
      ])
    ).toBeNull();
  });

  it("selects Continue Learning across subjects and falls through when a subject is done", () => {
    const firstTarget = selectContinueLearningTarget([
      {
        subjectCode: "mathematics",
        workingLevel: "grade_1",
        lessons: mathLessons,
        completedLessonIds: new Set(["m1"]),
      },
      {
        subjectCode: "english",
        workingLevel: "grade_2",
        lessons: englishLessons,
        completedLessonIds: new Set(),
      },
    ]);

    expect(firstTarget).toMatchObject({
      subjectCode: "mathematics",
      subjectTitle: "Mathematics",
      roomName: "Number Workshop",
      workingLevel: "grade_1",
      completedInSubject: 1,
      totalInSubject: 3,
    });
    expect(firstTarget?.lesson.id).toBe("m2");

    const secondTarget = selectContinueLearningTarget([
      {
        subjectCode: "mathematics",
        workingLevel: "grade_1",
        lessons: mathLessons,
        completedLessonIds: new Set(["m1", "m2", "m3"]),
      },
      {
        subjectCode: "english",
        workingLevel: "grade_2",
        lessons: englishLessons,
        completedLessonIds: new Set(["e1"]),
      },
    ]);

    expect(secondTarget).toMatchObject({
      subjectCode: "english",
      subjectTitle: "English",
      roomName: "Story Treehouse",
      workingLevel: "grade_2",
      completedInSubject: 1,
      totalInSubject: 2,
    });
    expect(secondTarget?.lesson.id).toBe("e2");
  });

  it("resolves metadata for core and future subjects", () => {
    expect(getSubjectDisplayMeta("mathematics")).toMatchObject({
      code: "mathematics",
      title: "Mathematics",
      roomName: "Number Workshop",
      theme: "coral",
      mascot: "dinosaur",
    });
    expect(getSubjectDisplayMeta("maths").code).toBe("mathematics");
    expect(getSubjectDisplayMeta("english")).toMatchObject({
      code: "english",
      title: "English",
      roomName: "Story Treehouse",
      theme: "teal",
      mascot: "owl",
    });
    expect(getSubjectDisplayMeta("science")).toMatchObject({
      code: "science",
      title: "Science",
      roomName: "Science Room",
      theme: "lavender",
      mascot: "owl",
    });
    expect(formatGradeLevelLabel("grade_2")).toBe("Grade 2");
  });

  it("isolates progression strictly by subject", () => {
    const mathProgress = computeLessonProgression(mathLessons, new Set(["m1", "m2", "m3"]));
    const englishProgress = computeLessonProgression(englishLessons, new Set(["m1", "m2", "m3"]));

    expect(mathProgress.every((item) => item.state === "completed")).toBe(true);
    expect(englishProgress.map((item) => [item.lesson.id, item.state])).toEqual([
      ["e1", "available"],
      ["e2", "locked"],
    ]);
  });

  it("does not carry prior working-level lesson completions into a new working-level lesson set", () => {
    const grade2MathLessons = [
      makeLesson("g2-m1", 1, "Place Value: Tens and Ones"),
      makeLesson("g2-m2", 2, "Comparing 2-Digit Numbers"),
    ];
    const priorGrade1Completions = new Set(["m1", "m2", "m3"]);

    const result = computeLessonProgression(grade2MathLessons, priorGrade1Completions);
    expect(result.map((item) => [item.lesson.id, item.state])).toEqual([
      ["g2-m1", "available"],
      ["g2-m2", "locked"],
    ]);
  });

  it("keeps completed lessons replayable and never targets locked or completed lessons for Continue Learning", () => {
    const progress = computeLessonProgression(mathLessons, new Set(["m1"]));
    expect(progress[0].state).toBe("completed");
    expect(progress[1].state).toBe("available");
    expect(progress[2].state).toBe("locked");

    const target = selectContinueLearningTarget([
      {
        subjectCode: "mathematics",
        workingLevel: "grade_1",
        lessons: mathLessons,
        completedLessonIds: new Set(["m1"]),
      },
    ]);
    expect(target?.lesson.id).toBe("m2");
    expect(target?.lesson.id).not.toBe("m1");
    expect(target?.lesson.id).not.toBe("m3");
  });

  it("does not mutate input lesson arrays or completion sets", () => {
    const lessonsCopy = [...mathLessons];
    const completedSet = new Set(["m1"]);

    computeLessonProgression(lessonsCopy, completedSet);
    selectContinueLearningTarget([
      {
        subjectCode: "mathematics",
        workingLevel: "grade_1",
        lessons: lessonsCopy,
        completedLessonIds: completedSet,
      },
    ]);

    expect(lessonsCopy).toEqual(mathLessons);
    expect(Array.from(completedSet)).toEqual(["m1"]);
  });
});
