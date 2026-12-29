import "server-only";
import { evaluateAnswer } from "@/modules/assessment";
import { isSeededPlaceholderYoutubeId, MIN_VIDEO_DURATION_SECONDS, MAX_VIDEO_DURATION_SECONDS } from "@/modules/content";
import { MIN_PILOT_ASSIGNMENT_QUESTIONS, MIN_PILOT_PRACTICE_QUESTIONS } from "@/modules/curriculum";

type Obj = Record<string, unknown>;
const object = (x: unknown): x is Obj => Boolean(x && typeof x === "object" && !Array.isArray(x));
const text = (x: unknown, min: number, max: number): x is string =>
  typeof x === "string" && x.trim().length >= min && x.length <= max;
const integer = (x: unknown, min: number, max: number) =>
  typeof x === "number" && Number.isInteger(x) && x >= min && x <= max;
const slug = (x: unknown): x is string => typeof x === "string" && /^[a-z0-9][a-z0-9-]{0,79}$/.test(x);
const normalize = (x: string) => x.trim().toLowerCase();

export type DraftPublicationStatus = "draft" | "reviewed" | "published" | "retired";
export interface CurriculumDraftRecord {
  id: string;
  content_key: string;
  version: number;
  revision: number;
  topic_id: string;
  status: DraftPublicationStatus;
  payload: Obj;
  reviewed_revision: number | null;
  review_note: string | null;
  published_lesson_id: string | null;
}
export type CurriculumDraftSummary = Omit<CurriculumDraftRecord,"payload">;
export interface PublicationTopic { id: string; title: string; grade: string; subject: string }

/** A draft can be incomplete; approval/publication requires every explicit gate. */
export function validateCurriculumPublication(payload: unknown): string[] {
  if (!object(payload)) return ["A lesson draft must be a JSON object."];
  const issues: string[] = [];
  if (!text(payload.title,3,120)) issues.push("Provide a lesson title (3–120 characters).");
  if (!text(payload.shortExplanation,10,2000)) issues.push("Provide an original learner-facing explanation.");
  if (!integer(payload.orderIndex,1,9999)) issues.push("Choose a positive lesson order.");
  const objectives = Array.isArray(payload.objectives) ? payload.objectives : [];
  const questions = Array.isArray(payload.questions) ? payload.questions : [];
  const videos = Array.isArray(payload.videos) ? payload.videos : [];
  if (objectives.length<1 || objectives.length>10) issues.push("Provide 1–10 learning objectives.");
  if (questions.length>30) issues.push("No more than 30 questions per lesson.");
  const keys = new Set<string>(), practiceKeys = new Set<string>(), assignmentKeys = new Set<string>();
  objectives.forEach((o,i)=>{
    if (!object(o) || !slug(o.key) || keys.has(o.key) || !text(o.description,3,280)) {
      issues.push(`Objective ${i+1} needs a unique key and description.`); return;
    }
    keys.add(o.key);
  });
  const stageOrders = new Set<string>(), prompts = new Set<string>();
  let practice=0, assignment=0;
  questions.forEach((q,i)=>{
    if (!object(q) || !slug(q.objectiveKey) || !keys.has(q.objectiveKey) ||
      typeof q.isAssignment!=="boolean" || !integer(q.orderIndex,1,99) ||
      !text(q.prompt,3,500) || !text(q.explanation,3,1000) ||
      !text(q.correctAnswer,1,1000) || !Array.isArray(q.options)) {
      issues.push(`Question ${i+1} needs a valid objective, prompt, answer, explanation and stage order.`); return;
    }
    const order = `${q.isAssignment}:${q.orderIndex}`;
    if (stageOrders.has(order) || prompts.has(normalize(q.prompt))) issues.push(`Question ${i+1} duplicates a stage order or prompt.`);
    stageOrders.add(order); prompts.add(normalize(q.prompt));
    if(q.isAssignment) {assignment++;assignmentKeys.add(q.objectiveKey);} else {practice++;practiceKeys.add(q.objectiveKey);}
    const options = q.options;
    let valid=false;
    if(q.type==="number_entry") valid=options.length===0 && /^\d{1,8}$/.test(q.correctAnswer);
    if(q.type==="true_false") valid=JSON.stringify(options)===JSON.stringify(["True","False"]) && ["True","False"].includes(q.correctAnswer);
    if(q.type==="multiple_choice" && options.length>=2 && options.length<=4 && options.every(o=>text(o,1,140))) {
      const choices=options as string[];
      valid=new Set(choices.map(normalize)).size===choices.length && choices.filter(o=>evaluateAnswer("multiple_choice",o,q.correctAnswer as string)).length===1;
    }
    if(q.type==="tap_to_match" && options.length>=2 && options.length<=4 && options.every(o=>object(o)&&text(o.left,1,120)&&text(o.right,1,120))) {
      const pairs=options as {left:string;right:string}[];
      try {
        const parsed=JSON.parse(q.correctAnswer);
        valid=new Set(pairs.map(p=>normalize(p.left))).size===pairs.length &&
          new Set(pairs.map(p=>normalize(p.right))).size===pairs.length &&
          JSON.stringify(parsed)===JSON.stringify(pairs) && evaluateAnswer("tap_to_match",q.correctAnswer,q.correctAnswer);
      } catch { valid=false; }
    }
    if(!valid) issues.push(`Question ${i+1} has invalid or ambiguous ${String(q.type)} options or answer.`);
  });
  if(practice<MIN_PILOT_PRACTICE_QUESTIONS || assignment<MIN_PILOT_ASSIGNMENT_QUESTIONS)
    issues.push(`Need at least ${MIN_PILOT_PRACTICE_QUESTIONS} practice and ${MIN_PILOT_ASSIGNMENT_QUESTIONS} assignment questions.`);
  if([...keys].some(k=>!practiceKeys.has(k)||!assignmentKeys.has(k))) issues.push("Each objective needs both practice and assignment coverage.");
  if(videos.length!==2) issues.push("Select a distinct primary and backup video.");
  const seenVideos=new Set<string>();
  videos.forEach((v,i)=>{
    if(!object(v) || typeof v.youtubeId!=="string" || !/^[A-Za-z0-9_-]{11}$/.test(v.youtubeId) ||
      isSeededPlaceholderYoutubeId(v.youtubeId) || seenVideos.has(v.youtubeId) ||
      !integer(v.durationSeconds,MIN_VIDEO_DURATION_SECONDS,MAX_VIDEO_DURATION_SECONDS) ||
      v.madeForKids!==true || v.hasCaptions!==true || v.embeddable!==true || v.humanReviewed!==true ||
      typeof v.channelId!=="string" || !/^UC[A-Za-z0-9_-]{22}$/.test(v.channelId) || !text(v.channelTitle,2,120) || !text(v.title,2,200) ||
      !text(v.reviewEvidence,8,500)) {issues.push(`Video ${i+1} needs a distinct reviewed non-placeholder ID, duration, safety/accessibility evidence and human playback review.`);return;}
    seenVideos.add(v.youtubeId);
  });
  return issues;
}
