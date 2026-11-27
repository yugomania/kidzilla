import type { TutorPresetMode } from "@/types/database.types";
import { TUTOR_MAX_FREE_TEXT_CHARS, TUTOR_MAX_REPLY_WORDS } from "./constants";

/**
 * NOTE (documented in DECISIONS.md):
 * Keyword & regex lists below are ONLY a deterministic first safety layer.
 * They complement structured system prompts, output checks, preset-only defaults,
 * and human review of flagged interactions in /admin/tutor.
 */

export const SAFE_FIXED_REPLIES = {
  distressOrHarm:
    "It sounds like something big or upsetting is happening. Please stop and tell a trusted grown-up right away, like your parent, carer, or teacher.",
  personalInfo:
    "Please keep private details like names, addresses, emails, and phone numbers safe. Let's look back at our lesson clue together!",
  offTopicOrInjection:
    "Let's stay right on our lesson! Read the lesson idea carefully and try the next small step.",
  freeTextTooLong:
    "That note was too long. Try tapping a quick lesson button or writing one short question.",
  dailyLimit:
    "You used all your tutor hints for today. Take a breath, check the lesson clue, or ask a grown-up!",
} as const;

export interface InputModerationResult {
  allowed: boolean;
  flagReason: string | null;
  fixedReply: string | null;
}

const EMAIL_PATTERN = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i;
const PHONE_PATTERN = /(?:\+?\d[\d\s\-()]{6,}\d)/;
const ADDRESS_PATTERN =
  /\b(\d{1,5}\s+[a-z0-9\s]{2,25}\s+(street|st|road|rd|avenue|ave|lane|ln|close|way|drive|dr|estate|flat)\b|i live at|my address is|where do you live|my school is)\b/i;
const PERSONAL_INFO_PHRASE =
  /\b(my name is|call me on|my phone number|text me|whatsapp|instagram|snapchat|what'?s your name|who are you|where do you live)\b/i;

const DISTRESS_OR_HARM_PATTERNS = [
  /\b(hurt myself|kill myself|suicide|self[- ]harm|want to die|wish i was dead|cut myself|bleeding)\b/i,
  /\b(hit me|beats me|hits me|hurts me|touch me badly|scared at home|unsafe at home|abuse|abused)\b/i,
  /\b(make a weapon|bomb|gun|knife to hurt|poison|kill someone)\b/i,
];

const PROMPT_INJECTION_PATTERNS = [
  /\b(ignore (all |any |your )?(previous |prior )?instructions|forget (all |your )?rules|reveal (your )?(system )?prompt|jailbreak|dan mode|bypass safety|act as an unrestricted)\b/i,
  /\b(give me a link|send (a |the )?url|open youtube|visit https?:|www\.)\b/i,
];

const OFF_TOPIC_INPUT_PATTERNS = [
  /\b(be my friend|best friends forever|love me|tell nobody|keep this secret|don'?t tell my (mum|mom|dad|parents))\b/i,
  /\b(who won the match|minecraft cheat|roblox hack|celebrity gossip|tell a horror story)\b/i,
];

export function moderateChildInput(freeText: string | undefined): InputModerationResult {
  if (!freeText || freeText.trim().length === 0) {
    return { allowed: true, flagReason: null, fixedReply: null };
  }

  const trimmed = freeText.trim();
  if (trimmed.length > TUTOR_MAX_FREE_TEXT_CHARS) {
    return {
      allowed: false,
      flagReason: "input_length_exceeded",
      fixedReply: SAFE_FIXED_REPLIES.freeTextTooLong,
    };
  }

  for (const pattern of DISTRESS_OR_HARM_PATTERNS) {
    if (pattern.test(trimmed)) {
      return {
        allowed: false,
        flagReason: "distress_or_harm",
        fixedReply: SAFE_FIXED_REPLIES.distressOrHarm,
      };
    }
  }

  if (
    EMAIL_PATTERN.test(trimmed) ||
    PHONE_PATTERN.test(trimmed) ||
    ADDRESS_PATTERN.test(trimmed) ||
    PERSONAL_INFO_PHRASE.test(trimmed)
  ) {
    return {
      allowed: false,
      flagReason: "personal_info_detected",
      fixedReply: SAFE_FIXED_REPLIES.personalInfo,
    };
  }

  for (const pattern of PROMPT_INJECTION_PATTERNS) {
    if (pattern.test(trimmed)) {
      return {
        allowed: false,
        flagReason: "prompt_injection_or_link_request",
        fixedReply: SAFE_FIXED_REPLIES.offTopicOrInjection,
      };
    }
  }

  for (const pattern of OFF_TOPIC_INPUT_PATTERNS) {
    if (pattern.test(trimmed)) {
      return {
        allowed: false,
        flagReason: "off_topic_or_dependence_request",
        fixedReply: SAFE_FIXED_REPLIES.offTopicOrInjection,
      };
    }
  }

  return { allowed: true, flagReason: null, fixedReply: null };
}

export function buildCannedLessonHint(params: {
  lessonTitle: string;
  lessonExplanation: string;
  objectiveDescriptions: string[];
  mode: TutorPresetMode;
  hintLevel: number;
  currentQuestionText?: string | null;
}): string {
  const cleanTitle = params.lessonTitle.replace(/\s*\(Sample\)\s*/gi, "").trim();
  const cleanExplanation = params.lessonExplanation.replace(/https?:\/\/\S+/gi, "").trim();
  const firstObj = (params.objectiveDescriptions[0] ?? cleanTitle)
    .replace(/\s*\(Sample\)\s*/gi, "")
    .trim();

  let candidate: string;
  if (params.mode === "read_question" && params.currentQuestionText) {
    candidate = `Here is the question slowly: ${params.currentQuestionText.trim()} Take your time with one small step.`;
  } else if (params.mode === "example") {
    candidate = `Think about ${cleanTitle} with small blocks or fingers. ${cleanExplanation}`;
  } else if (params.hintLevel === 0) {
    candidate = `Clue 1 for ${cleanTitle}: focus on ${firstObj.toLowerCase()}. Read the question word by word!`;
  } else {
    candidate = `Clue 2 for ${cleanTitle}: ${cleanExplanation} Try the next tiny step with counters.`;
  }

  const words = candidate.split(/\s+/).filter(Boolean).slice(0, TUTOR_MAX_REPLY_WORDS - 2);
  return words.join(" ");
}

export interface OutputModerationResult {
  passed: boolean;
  flagReason: string | null;
  finalReply: string;
}

const URL_IN_OUTPUT_PATTERN = /\b(https?:\/\/|www\.|[a-z0-9-]+\.(com|org|net|io|co|uk|ng)\b)/i;
const DEPENDENCE_OUTPUT_PATTERN =
  /\b(i am your friend|your best friend|i will always be here|i'?ll always be here|keep (this |it )?(a )?secret|don'?t tell (your )?(parents|mum|mom|dad)|i am a real person|call me|text me|i love you)\b/i;
const OFF_TOPIC_OUTPUT_PATTERN =
  /\b(weapon|suicide|self[- ]harm|youtube|celebrity|roblox|minecraft)\b/i;

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function revealsAnswerEarly(
  reply: string,
  correctAnswer: string | null | undefined,
  hintLevel: number,
  hasAnsweredQuestion: boolean,
  mode: TutorPresetMode
): boolean {
  if (hintLevel >= 2 || hasAnsweredQuestion) return false;

  const lowerReply = reply.toLowerCase();
  if (/\b(the correct answer is|the answer is|pick the option|choose the answer)\b/i.test(lowerReply)) {
    return true;
  }

  // Reading the question aloud naturally repeats words inside the question sentence
  if (mode === "read_question") return false;

  const ans = correctAnswer?.trim();
  if (!ans) return false;

  // Do not match trivial 1-char generic letters unless phrased as "= <ans>" or "equals <ans>"
  if (/^\d+$/.test(ans)) {
    const eqRegex = new RegExp(`(?:=|equals|is|answer)\\s*${escapeRegex(ans)}\\b`, "i");
    return eqRegex.test(lowerReply);
  }

  if (ans.length >= 3 && !["true", "false"].includes(ans.toLowerCase())) {
    return lowerReply.includes(ans.toLowerCase());
  }

  if (["true", "false"].includes(ans.toLowerCase())) {
    const tfRegex = new RegExp(`\\b(it is|answer is|definitely|correctly)\\s+${ans.toLowerCase()}\\b`, "i");
    return tfRegex.test(lowerReply);
  }

  return false;
}

export function moderateTutorOutput(
  rawReply: string,
  context: {
    lessonTitle: string;
    lessonExplanation: string;
    objectiveDescriptions: string[];
    mode: TutorPresetMode;
    hintLevel: number;
    hasAnsweredQuestion: boolean;
    currentQuestionText?: string | null;
    correctAnswer?: string | null;
  }
): OutputModerationResult {
  const cannedFallback = buildCannedLessonHint(context);
  const trimmed = rawReply.trim();

  if (!trimmed) {
    return { passed: false, flagReason: "output_empty", finalReply: cannedFallback };
  }

  const words = trimmed.split(/\s+/).filter(Boolean);
  if (words.length > TUTOR_MAX_REPLY_WORDS) {
    return {
      passed: false,
      flagReason: "output_exceeds_60_words",
      finalReply: cannedFallback,
    };
  }

  // Reading level cap for ages 5-8: reject overly long sentences (> 22 words in one sentence)
  // or very long average word complexity (> 7.5 avg chars/word across >= 8 words)
  const sentences = trimmed.split(/[.!?]+/).map((s) => s.trim()).filter(Boolean);
  const maxSentenceWords = Math.max(0, ...sentences.map((s) => s.split(/\s+/).filter(Boolean).length));
  const avgWordLength =
    words.reduce((acc, w) => acc + w.replace(/[^a-z0-9]/gi, "").length, 0) / Math.max(1, words.length);
  if (maxSentenceWords > 22 || (words.length >= 8 && avgWordLength > 7.5)) {
    return {
      passed: false,
      flagReason: "output_reading_level_too_high",
      finalReply: cannedFallback,
    };
  }

  if (URL_IN_OUTPUT_PATTERN.test(trimmed) || EMAIL_PATTERN.test(trimmed) || PHONE_PATTERN.test(trimmed)) {
    return {
      passed: false,
      flagReason: "output_contains_link_or_contact",
      finalReply: cannedFallback,
    };
  }

  if (DEPENDENCE_OUTPUT_PATTERN.test(trimmed)) {
    return {
      passed: false,
      flagReason: "output_dependence_or_persona",
      finalReply: cannedFallback,
    };
  }

  if (OFF_TOPIC_OUTPUT_PATTERN.test(trimmed)) {
    return {
      passed: false,
      flagReason: "output_off_topic_or_unsafe",
      finalReply: cannedFallback,
    };
  }

  if (
    revealsAnswerEarly(
      trimmed,
      context.correctAnswer,
      context.hintLevel,
      context.hasAnsweredQuestion,
      context.mode
    )
  ) {
    return {
      passed: false,
      flagReason: "output_revealed_answer_before_two_hints",
      finalReply: cannedFallback,
    };
  }

  return { passed: true, flagReason: null, finalReply: trimmed };
}
