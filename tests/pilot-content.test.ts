// Review-pack tests only. The pack is not a runtime import, DB seed or publishable curriculum.
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { evaluateAnswer, type QuestionType } from "../src/modules/assessment";

type Pair = { left: string; right: string };
type Question = {
  key: string; objectiveKey: string; isAssignment: boolean; orderIndex: number;
  status: string; type: QuestionType; prompt: string; options: string[] | Pair[];
  correctAnswer: string; explanation: string;
};
type Lesson = {
  key: string; grade: string; subject: string; sequence: number; title: string;
  shortExplanation: string; prerequisiteKeys: string[];
  objectives: Array<{ key: string; description: string }>;
  questions: Question[]; reviewStatus: string; publicationStatus: string;
  mediaReview: { brief: string; status: string; primary: null; backup: null };
};
const pack = JSON.parse(fs.readFileSync(path.join(process.cwd(), "content/pilot-drafts/primary-1-3-v1.json"), "utf8")) as {
  schemaVersion: number; publicationStatus: string; alignmentStatus: string; lessons: Lesson[];
};

describe("unpublished pilot content pack", () => {
  it("contains a complete proposed 30-lesson pilot with 60 objectives and 180 questions", () => {
    expect(pack.schemaVersion).toBe(1);
    expect(pack.publicationStatus).toBe("draft_only");
    expect(pack.alignmentStatus).toBe("educator_review_required");
    expect(pack.lessons).toHaveLength(30);
    expect(pack.lessons.flatMap(l => l.objectives)).toHaveLength(60);
    expect(pack.lessons.flatMap(l => l.questions)).toHaveLength(180);
    for (const grade of ["grade_1", "grade_2", "grade_3"]) {
      for (const subject of ["mathematics", "english"]) {
        const lessons = pack.lessons.filter(l => l.grade === grade && l.subject === subject);
        expect(lessons.map(l => l.sequence)).toEqual([1, 2, 3, 4, 5]);
      }
    }
    const keys = pack.lessons.flatMap(l => [l.key, ...l.objectives.map(o => o.key), ...l.questions.map(q => q.key)]);
    expect(new Set(keys).size).toBe(keys.length);
    const types = new Set(pack.lessons.flatMap(l => l.questions.map(q => q.type)));
    expect(types).toEqual(new Set(["multiple_choice", "true_false", "number_entry", "tap_to_match"]));
  });

  it.each(pack.lessons)("$key stays in draft with ordered, self-consistent questions", lesson => {
    expect(lesson.publicationStatus).toBe("draft_only");
    expect(lesson.reviewStatus).toBe("educator_review_required");
    expect(lesson.mediaReview).toMatchObject({ status: "human_review_required", primary: null, backup: null });
    expect(lesson.mediaReview.brief.trim()).not.toBe("");
    expect(lesson.shortExplanation.trim()).not.toBe("");
    expect(lesson.objectives).toHaveLength(2);
    expect(lesson.questions).toHaveLength(6);
    expect(new Set(lesson.questions.map(q => q.prompt.toLowerCase().trim())).size).toBe(6);
    const earlier = pack.lessons.filter(l => l.grade === lesson.grade && l.subject === lesson.subject && l.sequence < lesson.sequence);
    expect(lesson.prerequisiteKeys).toEqual(earlier.length ? [earlier.at(-1)!.key] : []);
    const objectiveKeys = lesson.objectives.map(o => o.key);
    for (const assignment of [false, true]) {
      const questions = lesson.questions.filter(q => q.isAssignment === assignment);
      expect(questions.map(q => q.orderIndex)).toEqual([1, 2, 3]);
      expect(new Set(questions.map(q => q.objectiveKey))).toEqual(new Set(objectiveKeys));
    }
    for (const q of lesson.questions) {
      expect(q.status).toBe("draft");
      expect(q.prompt.trim()).not.toBe("");
      expect(q.explanation.trim()).not.toBe("");
      expect(evaluateAnswer(q.type, q.correctAnswer, q.correctAnswer)).toBe(true);
      if (q.type === "multiple_choice" || q.type === "true_false") {
        const options = q.options as string[];
        expect(options.every(o => typeof o === "string" && o.trim() === o && o.length > 0)).toBe(true);
        expect(new Set(options.map(o => o.toLowerCase())).size).toBe(options.length);
        expect(options.length).toBeGreaterThanOrEqual(2);
        expect(options.filter(o => evaluateAnswer(q.type, o, q.correctAnswer))).toEqual([q.correctAnswer]);
        if (q.type === "true_false") expect(options).toEqual(["True", "False"]);
      } else if (q.type === "number_entry") {
        expect(q.options).toEqual([]);
        expect(q.correctAnswer).toMatch(/^\d+$/);
        expect(evaluateAnswer(q.type, Number(q.correctAnswer) + 1, q.correctAnswer)).toBe(false);
        // Independently calculate plain numeric expression questions.
        const expression = q.prompt.match(/^(\d+)\s*([+−×÷])\s*(\d+)\s*=\s*\?$/);
        if (expression) {
          const [, a, op, b] = expression;
          const x = Number(a), y = Number(b);
          const result = op === "+" ? x + y : op === "−" ? x - y : op === "×" ? x * y : x / y;
          expect(Number(q.correctAnswer)).toBe(result);
        }
      } else {
        const pairs = q.options as Pair[];
        expect(pairs.length).toBeGreaterThanOrEqual(2);
        expect(new Set(pairs.map(p => p.left.toLowerCase())).size).toBe(pairs.length);
        expect(new Set(pairs.map(p => p.right.toLowerCase())).size).toBe(pairs.length);
        expect(JSON.parse(q.correctAnswer)).toEqual(pairs);
        expect(evaluateAnswer(q.type, JSON.stringify([...pairs].reverse()), q.correctAnswer)).toBe(true);
        const swapped = pairs.map((p, i) => ({ left: p.left, right: pairs[(i + 1) % pairs.length].right }));
        expect(evaluateAnswer(q.type, JSON.stringify(swapped), q.correctAnswer)).toBe(false);
      }
    }
  });
});
