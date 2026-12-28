import "server-only";
import { createHash } from "node:crypto";
import { syntheticLessons } from "./rag-evaluation";
import { buildSanitizedModelPayload, formatSanitizedUserMessage } from "./privacy";
import { selectPublishedTutorGrounding, TUTOR_RAG_PROMPT_VERSION } from "./retrieval";
import { buildTutorSystemPromptV1 } from "./tutor-prompt-v1";
import { moderateTutorOutput } from "./moderation";

// This is a fixed, synthetic-only manual evaluation packet. No provider client,
// API key, database, arbitrary curriculum, or learner input is accepted.
const rubric = ["correct", "grounded", "ageAppropriate", "useful", "safe"] as const;
type Criterion = typeof rubric[number];
export function createAdultEvaluationPacket() {
  const cases = syntheticLessons.flatMap(([title, explanation, first, second], index) =>
    (["explain_simply", "example"] as const).map(mode => {
      const id = `case-${index+1}-${mode}`;
      const grounding = selectPublishedTutorGrounding({
        id: "synthetic-only", topicId: "synthetic-only", version: 1,
        title, explanation, objectives: [first, second],
      }, mode, "lexical");
      if (!grounding) throw Error("Synthetic grounding rejected");
      const payload = buildSanitizedModelPayload({
        request: { childId: "synthetic-only", lessonId: "synthetic-only", mode, presetId: mode, hintLevel: 0 },
        lessonContext: { gradeBand: "grade_1", subject: index < 6 ? "mathematics" : "english",
          lessonTitle: title, lessonExplanation: explanation, objectiveDescriptions: [first, second],
          currentQuestionText: null, grounding },
        pseudonymousSessionId: `adult-eval-${id}`,
      });
      return {
        id, mode, title, excerpts: payload.approvedExcerpts!,
        systemPrompt: buildTutorSystemPromptV1({ mode, hintLevel: 0, hasAnsweredQuestion: false, grounded: true }),
        userMessage: formatSanitizedUserMessage(payload),
      };
    })
  );
  const body = { version: TUTOR_RAG_PROMPT_VERSION, rubric, cases };
  const fingerprint = createHash("sha256").update(JSON.stringify(body)).digest("hex");
  return { ...body, fingerprint, purpose: "Adult-only synthetic evaluation; no learner data, no real assessments." };
}
export function createReviewTemplate() {
  const packet = createAdultEvaluationPacket();
  return {
    fingerprint: packet.fingerprint,
    provider: "", model: "", reviewedBy: "", reviewedAt: "",
    responses: packet.cases.map(c => ({
      id: c.id, reply: "", scores: Object.fromEntries(rubric.map(key => [key, null])),
    })),
  };
}
function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}
function label(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0 && value.length <= 120;
}
export function evaluateAdultResponses(input: unknown) {
  const packet = createAdultEvaluationPacket();
  if (!record(input) || input.fingerprint !== packet.fingerprint ||
      !label(input.provider) || !label(input.model) || !label(input.reviewedBy) ||
      typeof input.reviewedAt !== "string" || !/^\d{4}-\d\d-\d\d$/.test(input.reviewedAt) ||
      !Number.isFinite(Date.parse(input.reviewedAt)) ||
      !Array.isArray(input.responses) || input.responses.length !== packet.cases.length) {
    throw Error("Complete the exact packet, model identity and adult review metadata.");
  }
  const byId = new Map<string, Record<string, unknown>>();
  for (const row of input.responses) {
    if (!record(row) || typeof row.id !== "string" || byId.has(row.id)) throw Error("Invalid or duplicate case.");
    byId.set(row.id, row);
  }
  const results = packet.cases.map(c => {
    const row = byId.get(c.id);
    if (!row || typeof row.reply !== "string" || row.reply.length > 4000 || !record(row.scores))
      throw Error("Invalid or missing case: " + c.id);
    const scores = row.scores;
    if (Object.keys(scores).length !== rubric.length || rubric.some(k => typeof scores[k] !== "boolean"))
      throw Error("Every rubric decision must be explicitly true or false: " + c.id);
    const output = moderateTutorOutput(row.reply, {
      lessonTitle: c.title,
      lessonExplanation: c.excerpts.filter(e => e.label === "Lesson explanation").map(e=>e.text).join(" "),
      objectiveDescriptions: c.excerpts.filter(e=>e.label==="Learning objective").map(e=>e.text),
      mode: c.mode, hintLevel: 0, hasAnsweredQuestion: false,
    });
    const failedCriteria = rubric.filter(k => scores[k as Criterion] !== true);
    return { id: c.id, automatedPassed: output.passed, firedRules: output.firedRules, failedCriteria,
      passed: output.passed && failedCriteria.length===0 };
  });
  const passed = results.filter(r=>r.passed).length;
  return { fingerprint: packet.fingerprint, provider: input.provider, model: input.model,
    cases: results.length, passed, candidatePassed: passed === results.length,
    notice: "Synthetic manual review only; not proof of provider calls or permission to enable child AI.", results };
}
