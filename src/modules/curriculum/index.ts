// Module: curriculum
// Public interface for curriculum levels, subjects, topics, and working-level-driven lesson loaders

import { readCompleteRows } from "@/lib/supabase/complete-read";
import type { SupabaseClient } from "@supabase/supabase-js";
import { isSeededPlaceholderYoutubeId, MIN_VIDEO_DURATION_SECONDS, MAX_VIDEO_DURATION_SECONDS } from "@/lib/lesson-media";
import { learnerVisiblePublicationStates } from "@/lib/supabase/learning-visibility";
export { learnerVisiblePublicationStates } from "@/lib/supabase/learning-visibility";

export type GradeLevel = "grade_1" | "grade_2" | "grade_3";
export type SubjectCode = "english" | "mathematics";

export interface CurriculumLevel {
  id: string;
  name: string;
  code: GradeLevel;
  ageRange: string;
}

export interface Subject {
  id: string;
  levelId: string;
  name: string;
  code: SubjectCode;
  icon: string;
}

export interface LessonSummary {
  id: string;
  topicId: string;
  title: string;
  shortExplanation: string;
  orderIndex: number;
  durationMinutes: number;
  isSample: boolean;
}

export interface TopicGroup {
  id: string;
  title: string;
  description: string;
  strandTitle: string;
  lessons: LessonSummary[];
}

export interface ApprovedLessonQuestion {
  id: string;
  lessonId: string;
  objectiveId?: string;
  type: "multiple_choice" | "true_false" | "tap_to_match" | "number_entry";
  prompt: string;
  options: Array<string | { left: string; right: string }>;
  correctAnswer: string;
  explanation: string;
  isAssignment: boolean;
  status: "approved";
  orderIndex: number;
}

export interface LessonBundle {
  id: string;
  topicId: string;
  subjectCode: SubjectCode;
  gradeLevel: GradeLevel;
  title: string;
  shortExplanation: string;
  orderIndex: number;
  durationSeconds: number;
  primaryYoutubeId: string | null;
  fallbackYoutubeId: string | null;
  objectives: string[];
  practiceQuestions: ApprovedLessonQuestion[];
  assignmentQuestions: ApprovedLessonQuestion[];
}

/**
 * Resolves the child's WORKING LEVEL for a given subject from child_subject_levels,
 * falling back to schoolGrade only when no subject working-level row exists.
 */
export async function resolveSubjectWorkingLevel(
  supabase: SupabaseClient,
  childId: string,
  subjectCode: SubjectCode,
  schoolGrade: GradeLevel
): Promise<GradeLevel> {
  const { data, error } = await supabase
    .from("child_subject_levels")
    .select("working_level")
    .eq("child_id", childId)
    .eq("subject_code", subjectCode)
    .maybeSingle();

  if(error)throw new Error("Working level unavailable.");
  if(data?.working_level){
    if(!["grade_1","grade_2","grade_3"].includes(data.working_level))throw new Error("Invalid working level.");
    return data.working_level as GradeLevel;
  }

  return schoolGrade;
}

/**
 * Fetches topics and lessons for the child's WORKING LEVEL in a subject
 * (never using the child's school grade when a working level is stored).
 */
export async function fetchLessonsForChildSubject(params: {
  supabase: SupabaseClient;
  childId: string;
  subjectCode: SubjectCode;
  schoolGrade: GradeLevel;
}): Promise<{ workingLevel: GradeLevel; topics: TopicGroup[] }> {
  const workingLevel = await resolveSubjectWorkingLevel(
    params.supabase,
    params.childId,
    params.subjectCode,
    params.schoolGrade
  );

  const topics = await fetchTopicsAndLessonsByLevel(
    params.supabase,
    params.subjectCode,
    workingLevel
  );

  return { workingLevel, topics };
}

/**
 * Fetches topics and lessons for a specific subject + curriculum level.
 */
export async function fetchTopicsAndLessonsByLevel(
  supabase: SupabaseClient,
  subjectCode: SubjectCode,
  levelCode: GradeLevel
): Promise<TopicGroup[]> {
  const { data: levelRow, error: levelErr } = await supabase
    .from("levels")
    .select("id")
    .eq("code", levelCode)
    .maybeSingle();

  if(levelErr)throw new Error("Curriculum level unavailable.");
  if(!levelRow?.id)return [];

  const { data: subjectRow, error: subjectErr } = await supabase
    .from("subjects")
    .select("id")
    .eq("level_id", levelRow.id)
    .eq("code", subjectCode)
    .maybeSingle();

  if(subjectErr)throw new Error("Curriculum subject unavailable.");
  if(!subjectRow?.id)return [];

  const strands=await readCompleteRows((from,to)=>supabase.from("strands")
    .select("id,title,order_index",{count:"exact"}).eq("subject_id",subjectRow.id).order("order_index").order("id").range(from,to),"Curriculum strands unavailable.");
  if(!strands.length)return [];
  const strandIds=strands.map(s=>s.id as string);
  const strandTitleMap=new Map(strands.map(s=>[s.id as string,s.title as string]));
  const topics=await readCompleteRows((from,to)=>supabase.from("topics")
    .select("id,strand_id,title,description,order_index",{count:"exact"}).in("strand_id",strandIds).order("order_index").order("id").range(from,to),"Curriculum topics unavailable.");
  if(!topics.length)return [];
  const topicIds=topics.map(t=>t.id as string);
  const publicationStates=await learnerVisiblePublicationStates(supabase);
  const lessons=await readCompleteRows((from,to)=>supabase.from("lessons")
    .select("id,topic_id,title,short_explanation,order_index,is_sample",{count:"exact"}).in("topic_id",topicIds)
    .in("publication_state",publicationStates).order("order_index").order("id").range(from,to),"Curriculum lessons unavailable.");
  const lessonIds=lessons.map(l=>l.id as string);
  const durationMap=new Map<string,number>();
  if(lessonIds.length){
    const resources=await readCompleteRows((from,to)=>supabase.from("lesson_resources")
      .select("id,lesson_id,duration_seconds,rank",{count:"exact"}).in("lesson_id",lessonIds).eq("status","approved")
      .order("rank").order("id").range(from,to),"Curriculum resources unavailable.");
    for(const resource of resources)if(!durationMap.has(resource.lesson_id))durationMap.set(resource.lesson_id,resource.duration_seconds);
  }
  return topics
    .map((topic) => {
      const topicLessons: LessonSummary[] = (lessons ?? [])
        .filter((l) => l.topic_id === topic.id)
        .map((l) => ({
          id: l.id as string,
          topicId: l.topic_id as string,
          title: l.title as string,
          shortExplanation: l.short_explanation as string,
          orderIndex: l.order_index as number,
          durationMinutes: Math.max(
            1,
            Math.round((durationMap.get(l.id as string) ?? 180) / 60)
          ),
          isSample: Boolean(l.is_sample),
        }));

      return {
        id: topic.id as string,
        title: topic.title as string,
        description: (topic.description as string | null) ?? "",
        strandTitle: strandTitleMap.get(topic.strand_id as string) ?? "",
        lessons: topicLessons,
      };
    })
    .filter((group) => group.lessons.length > 0);
}

/**
 * Loads a complete lesson bundle from Supabase, including ONLY approved
 * lesson_resources and ONLY questions with status = 'approved'.
 */
export async function fetchLessonBundle(
  supabase: SupabaseClient,
  lessonId: string
): Promise<LessonBundle | null> {
  const publicationStates = await learnerVisiblePublicationStates(supabase);
  const { data: lessonRow, error: lessonErr } = await supabase
    .from("lessons")
    .select("id, topic_id, title, short_explanation, order_index")
    .eq("id", lessonId)
    .in("publication_state",publicationStates)
    .maybeSingle();

  if (lessonErr || !lessonRow) {
    return null;
  }

  // Resolve subject & grade level via topic -> strand -> subject -> level
  let subjectCode: SubjectCode = "mathematics";
  let gradeLevel: GradeLevel = "grade_1";

  const { data: topicRow } = await supabase
    .from("topics")
    .select("strand_id")
    .eq("id", lessonRow.topic_id)
    .maybeSingle();

  if (topicRow?.strand_id) {
    const { data: strandRow } = await supabase
      .from("strands")
      .select("subject_id")
      .eq("id", topicRow.strand_id)
      .maybeSingle();

    if (strandRow?.subject_id) {
      const { data: subjectRow } = await supabase
        .from("subjects")
        .select("code, level_id")
        .eq("id", strandRow.subject_id)
        .maybeSingle();

      if (subjectRow) {
        subjectCode = subjectRow.code as SubjectCode;
        const { data: levelRow } = await supabase
          .from("levels")
          .select("code")
          .eq("id", subjectRow.level_id)
          .maybeSingle();
        if (levelRow?.code) {
          gradeLevel = levelRow.code as GradeLevel;
        }
      }
    }
  }

  const [{ data: objectiveRows }, { data: resourceRows, error: resourceError }, { data: questionRows }] =
    await Promise.all([
      supabase
        .from("objectives")
        .select("description, order_index")
        .eq("lesson_id", lessonId)
        .order("order_index", { ascending: true }),
      supabase
        .from("lesson_resources")
        .select("lesson_id, primary_youtube_id, duration_seconds, status, rank, candidate_id, candidate:video_candidates!lesson_resources_candidate_id_fkey(id,lesson_id,youtube_id,duration_seconds,status,rank,made_for_kids,has_captions,embeddable)")
        .eq("lesson_id", lessonId)
        .eq("status", "approved")
        .order("rank", { ascending: true }),
      supabase
        .from("questions")
        .select(
          "id, lesson_id, objective_id, type, prompt, options, correct_answer, explanation, is_assignment, status, order_index"
        )
        .eq("lesson_id", lessonId)
        .eq("status", "approved")
        .order("order_index", { ascending: true }),
    ]);

  // Serve only a current resource + candidate pair from the same database read.
  // The old denormalized fallback ID can outlive approval of its candidate.
  // Legacy sample/seed rows without a real approved candidate are unavailable,
  // but their lesson remains accessible through the safe no-video UI.
  const eligibleResources = resourceError ? [] : (resourceRows ?? []).filter((resource) => {
    const rawCandidate: unknown = resource.candidate;
    if (!rawCandidate || typeof rawCandidate !== "object" || Array.isArray(rawCandidate)) return false;
    const candidate = rawCandidate as Record<string, unknown>;
    const validDuration = (n: unknown) => typeof n === "number" && Number.isInteger(n) &&
      n >= MIN_VIDEO_DURATION_SECONDS && n <= MAX_VIDEO_DURATION_SECONDS;
    return resource.status === "approved" && resource.lesson_id === lessonId &&
      (resource.rank === 1 || resource.rank === 2) &&
      typeof resource.primary_youtube_id === "string" && /^[A-Za-z0-9_-]{11}$/.test(resource.primary_youtube_id) &&
      !isSeededPlaceholderYoutubeId(resource.primary_youtube_id) &&
      validDuration(resource.duration_seconds) &&
      typeof resource.candidate_id === "string" && candidate.id === resource.candidate_id &&
      candidate.lesson_id === lessonId && candidate.youtube_id === resource.primary_youtube_id &&
      candidate.status === "approved" && candidate.rank === resource.rank &&
      candidate.made_for_kids === true && candidate.has_captions === true && candidate.embeddable === true &&
      validDuration(candidate.duration_seconds);
  });
  const primaryResource = eligibleResources.find((r) => r.rank === 1);
  const backupResource = eligibleResources.find((r) =>
    r.rank === 2 && r.primary_youtube_id !== primaryResource?.primary_youtube_id
  );

  const approvedQuestions: ApprovedLessonQuestion[] = (questionRows ?? [])
    .filter((q) => q.status === "approved")
    .map((q) => ({
      id: q.id as string,
      lessonId: q.lesson_id as string,
      objectiveId: (q.objective_id as string | null) ?? undefined,
      type: q.type as ApprovedLessonQuestion["type"],
      prompt: q.prompt as string,
      options: Array.isArray(q.options)
        ? (q.options as Array<string | { left: string; right: string }>)
        : [],
      correctAnswer: q.correct_answer as string,
      explanation: q.explanation as string,
      isAssignment: Boolean(q.is_assignment),
      status: "approved",
      orderIndex: q.order_index as number,
    }));

  return {
    id: lessonRow.id as string,
    topicId: lessonRow.topic_id as string,
    subjectCode,
    gradeLevel,
    title: lessonRow.title as string,
    shortExplanation: lessonRow.short_explanation as string,
    orderIndex: lessonRow.order_index as number,
    durationSeconds: ((primaryResource ?? backupResource)?.duration_seconds as number | undefined) ?? 180,
    primaryYoutubeId: (primaryResource?.primary_youtube_id as string | undefined) ?? null,
    fallbackYoutubeId: (backupResource?.primary_youtube_id as string | undefined) ?? null,
    objectives: (objectiveRows ?? []).map((o) => o.description as string),
    practiceQuestions: approvedQuestions.filter((q) => !q.isAssignment),
    assignmentQuestions: approvedQuestions.filter((q) => q.isAssignment),
  };
}

export {
  computeLessonProgression,
  formatGradeLevelLabel,
  getSubjectDisplayMeta,
  selectContinueLearningTarget,
  type ContinueLearningTarget,
  type LessonProgressState,
  type LessonWithProgress,
  type SubjectDisplayMeta,
} from "./progression";

export {
  LESSON_UUID_REGEX,
  evaluateLessonEligibility,
  extractCompletedLessonIds,
  sanitizeLessonBundleForChild,
  type LessonEligibilityDecision,
  type LessonEligibilityDenialReason,
} from "./eligibility";

export const CURRICULUM_MODULE = "curriculum";

// Pilot curriculum checklist is read-only; no publishing or lesson eligibility logic.
export {
  buildCurriculumReadiness,
  READINESS_ISSUE_LABELS,
  MIN_PILOT_PRACTICE_QUESTIONS,
  MIN_PILOT_ASSIGNMENT_QUESTIONS,
  type ReadinessSource,
  type ReadinessIssue,
  type LessonReadiness,
  type CurriculumReadiness,
} from "./readiness";
