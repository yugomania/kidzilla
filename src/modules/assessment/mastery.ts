import type { SupabaseClient } from "@supabase/supabase-js";
import { learnerVisiblePublicationStates } from "@/lib/supabase/learning-visibility";
import type { GradeLevel, MasteryStatus, ProposalDirection, SubjectCode } from "@/types/database.types";
import {
  GRADE_LEVEL_SEQUENCE,
  MASTERY_MIN_ATTEMPTS_FOR_EVALUATION,
  MASTERY_NEEDS_REVISION_MAX_CORRECT,
  MASTERY_SECURE_MIN_CORRECT,
  MASTERY_WINDOW_SIZE,
  PROPOSAL_DISMISSAL_COOLDOWN_DAYS,
  PROPOSAL_DOWN_NEEDS_REVISION_RATIO,
  PROPOSAL_UP_SECURE_RATIO,
} from "./mastery-constants";

export interface ObjectiveMasteryEvaluation {
  status: MasteryStatus;
  recentAttemptsCount: number;
  recentCorrectCount: number;
}

export interface WorkingLevelProposalCandidate {
  direction: ProposalDirection;
  currentLevel: GradeLevel;
  proposedLevel: GradeLevel;
  reason: string;
}

export interface PrerequisiteEdge {
  objectiveId: string;
  prerequisiteObjectiveId: string;
}

/**
 * Evaluates mastery from an objective's chronological attempts (oldest -> newest or newest sliced).
 * Rule:
 * - Look at the last 5 attempts on the objective.
 * - Fewer than 3 attempts -> "learning".
 * - 4 or more correct of last 5 -> "secure".
 * - 1 or fewer correct of last 5 (with at least 3 attempts) -> "needs_revision".
 * - Otherwise -> "learning".
 */
export function computeObjectiveMasteryStatus(
  chronologicalIsCorrect: ReadonlyArray<boolean>
): ObjectiveMasteryEvaluation {
  const recentWindow = chronologicalIsCorrect.slice(-MASTERY_WINDOW_SIZE);
  const recentAttemptsCount = recentWindow.length;
  const recentCorrectCount = recentWindow.filter(Boolean).length;

  if (recentAttemptsCount < MASTERY_MIN_ATTEMPTS_FOR_EVALUATION) {
    return {
      status: "learning",
      recentAttemptsCount,
      recentCorrectCount,
    };
  }

  if (recentCorrectCount >= MASTERY_SECURE_MIN_CORRECT) {
    return {
      status: "secure",
      recentAttemptsCount,
      recentCorrectCount,
    };
  }

  if (recentCorrectCount <= MASTERY_NEEDS_REVISION_MAX_CORRECT) {
    return {
      status: "needs_revision",
      recentAttemptsCount,
      recentCorrectCount,
    };
  }

  return {
    status: "learning",
    recentAttemptsCount,
    recentCorrectCount,
  };
}

export interface DismissedProposalRecord {
  proposedLevel: GradeLevel;
  direction: ProposalDirection;
  resolvedAt: string;
}

/**
 * Returns true if the same proposal (level + direction) was dismissed within the last 14 days.
 */
export function isProposalInDismissalCooldown(
  dismissedProposals: ReadonlyArray<DismissedProposalRecord>,
  proposedLevel: GradeLevel,
  direction: ProposalDirection,
  now: Date = new Date()
): boolean {
  const cutoffMs = now.getTime() - PROPOSAL_DISMISSAL_COOLDOWN_DAYS * 24 * 60 * 60 * 1000;
  return dismissedProposals.some((d) => {
    if (d.proposedLevel !== proposedLevel || d.direction !== direction) return false;
    const resolvedMs = new Date(d.resolvedAt).getTime();
    return !Number.isNaN(resolvedMs) && resolvedMs >= cutoffMs;
  });
}

/**
 * Evaluates whether a child qualifies for an UP or DOWN working-level proposal in a subject.
 * Proposals never modify child_subject_levels automatically; parents accept/dismiss in Part B.
 */
export function evaluateWorkingLevelProposal(params: {
  subjectCode: SubjectCode;
  currentLevel: GradeLevel;
  currentLevelObjectiveIds: ReadonlyArray<string>;
  belowLevelObjectiveIds: ReadonlyArray<string>;
  prerequisiteEdges: ReadonlyArray<PrerequisiteEdge>;
  masteryByObjectiveId: ReadonlyMap<string, MasteryStatus>;
}): WorkingLevelProposalCandidate | null {
  const totalCurrent = params.currentLevelObjectiveIds.length;
  if (totalCurrent === 0) return null;

  const levelIdx = GRADE_LEVEL_SEQUENCE.indexOf(params.currentLevel);
  if (levelIdx === -1) return null;

  // 1. Check UP proposal (>= 80% secure at current working level)
  if (levelIdx < GRADE_LEVEL_SEQUENCE.length - 1) {
    const secureCount = params.currentLevelObjectiveIds.filter(
      (id) => params.masteryByObjectiveId.get(id) === "secure"
    ).length;

    if (secureCount / totalCurrent >= PROPOSAL_UP_SECURE_RATIO) {
      const nextLevel = GRADE_LEVEL_SEQUENCE[levelIdx + 1];
      return {
        direction: "up",
        currentLevel: params.currentLevel,
        proposedLevel: nextLevel,
        reason: `Mastered ${secureCount} of ${totalCurrent} objectives (${Math.round(
          (secureCount / totalCurrent) * 100
        )}%) at ${params.currentLevel.replace("_", " ")}.`,
      };
    }
  }

  // 2. Check DOWN proposal (>= 50% needs_revision at current level AND >= 1 prerequisite from level below is needs_revision)
  if (levelIdx > 0) {
    const currentSet = new Set(params.currentLevelObjectiveIds);
    const belowSet = new Set(params.belowLevelObjectiveIds);

    const needsRevisionCount = params.currentLevelObjectiveIds.filter(
      (id) => params.masteryByObjectiveId.get(id) === "needs_revision"
    ).length;

    if (needsRevisionCount / totalCurrent >= PROPOSAL_DOWN_NEEDS_REVISION_RATIO) {
      const hasBelowPrereqNeedsRevision = params.prerequisiteEdges.some(
        (edge) =>
          currentSet.has(edge.objectiveId) &&
          belowSet.has(edge.prerequisiteObjectiveId) &&
          params.masteryByObjectiveId.get(edge.prerequisiteObjectiveId) === "needs_revision"
      );

      if (hasBelowPrereqNeedsRevision) {
        const prevLevel = GRADE_LEVEL_SEQUENCE[levelIdx - 1];
        return {
          direction: "down",
          currentLevel: params.currentLevel,
          proposedLevel: prevLevel,
          reason: `${needsRevisionCount} of ${totalCurrent} objectives need revision alongside a prerequisite from ${prevLevel.replace(
            "_",
            " "
          )}.`,
        };
      }
    }
  }

  return null;
}

async function fetchObjectiveIdsForSubjectLevel(
  supabase: SupabaseClient,
  subjectCode: SubjectCode,
  levelCode: GradeLevel
): Promise<string[]> {
  const { data: levelRow } = await supabase
    .from("levels")
    .select("id")
    .eq("code", levelCode)
    .maybeSingle();
  if (!levelRow?.id) return [];

  const { data: subjectRow } = await supabase
    .from("subjects")
    .select("id")
    .eq("level_id", levelRow.id)
    .eq("code", subjectCode)
    .maybeSingle();
  if (!subjectRow?.id) return [];

  const { data: strands } = await supabase
    .from("strands")
    .select("id")
    .eq("subject_id", subjectRow.id);
  const strandIds = (strands ?? []).map((s) => s.id as string);
  if (strandIds.length === 0) return [];

  const { data: topics } = await supabase
    .from("topics")
    .select("id")
    .in("strand_id", strandIds);
  const topicIds = (topics ?? []).map((t) => t.id as string);
  if (topicIds.length === 0) return [];

  const publicationStates = await learnerVisiblePublicationStates(supabase);
  const { data: lessons } = await supabase
    .from("lessons")
    .select("id")
    .in("topic_id", topicIds).in("publication_state",publicationStates);
  const lessonIds = (lessons ?? []).map((l) => l.id as string);
  if (lessonIds.length === 0) return [];

  const { data: objectives } = await supabase
    .from("objectives")
    .select("id")
    .in("lesson_id", lessonIds);

  return (objectives ?? []).map((o) => o.id as string);
}

async function resolveLessonSubjectCode(
  supabase: SupabaseClient,
  lessonId: string
): Promise<{ subjectCode: SubjectCode; lessonLevel: GradeLevel } | null> {
  const { data: lessonRow } = await supabase
    .from("lessons")
    .select("topic_id")
    .eq("id", lessonId)
    .maybeSingle();
  if (!lessonRow?.topic_id) return null;

  const { data: topicRow } = await supabase
    .from("topics")
    .select("strand_id")
    .eq("id", lessonRow.topic_id)
    .maybeSingle();
  if (!topicRow?.strand_id) return null;

  const { data: strandRow } = await supabase
    .from("strands")
    .select("subject_id")
    .eq("id", topicRow.strand_id)
    .maybeSingle();
  if (!strandRow?.subject_id) return null;

  const { data: subjectRow } = await supabase
    .from("subjects")
    .select("code, level_id")
    .eq("id", strandRow.subject_id)
    .maybeSingle();
  if (!subjectRow) return null;

  const { data: levelRow } = await supabase
    .from("levels")
    .select("code")
    .eq("id", subjectRow.level_id)
    .maybeSingle();

  return {
    subjectCode: subjectRow.code as SubjectCode,
    lessonLevel: (levelRow?.code as GradeLevel | undefined) ?? "grade_1",
  };
}

/**
 * Updates objective_mastery for a child & objective from attempts, and inserts a
 * pending working_level_proposal if thresholds are crossed. Never modifies child_subject_levels.
 */
export async function updateObjectiveMasteryAndProposeLevel(params: {
  supabase: SupabaseClient;
  childId: string;
  lessonId: string;
  questionId: string;
}): Promise<{ masteryStatus: MasteryStatus | null; proposalCreated: boolean }> {
  const { data: questionRow } = await params.supabase
    .from("questions")
    .select("objective_id")
    .eq("id", params.questionId)
    .maybeSingle();

  const objectiveId = (questionRow?.objective_id as string | null) ?? null;
  if (!objectiveId) {
    return { masteryStatus: null, proposalCreated: false };
  }

  // Fetch all questions linked to this objective so we can pull all attempts for the objective
  const { data: objQuestions } = await params.supabase
    .from("questions")
    .select("id")
    .eq("objective_id", objectiveId);

  const objQuestionIds = (objQuestions ?? []).map((q) => q.id as string);
  if (objQuestionIds.length === 0) {
    return { masteryStatus: null, proposalCreated: false };
  }

  const { data: attemptRows } = await params.supabase
    .from("attempts")
    .select("is_correct, attempted_at")
    .eq("child_id", params.childId)
    .in("question_id", objQuestionIds)
    .order("attempted_at", { ascending: true });

  const allAttempts = attemptRows ?? [];
  const evaluation = computeObjectiveMasteryStatus(
    allAttempts.map((a) => Boolean(a.is_correct))
  );
  const lastAttemptedAt =
    allAttempts.length > 0
      ? (allAttempts[allAttempts.length - 1].attempted_at as string)
      : new Date().toISOString();

  await params.supabase.from("objective_mastery").upsert(
    {
      child_id: params.childId,
      objective_id: objectiveId,
      status: evaluation.status,
      attempts_count: allAttempts.length,
      recent_attempts_count: evaluation.recentAttemptsCount,
      recent_correct_count: evaluation.recentCorrectCount,
      last_attempted_at: lastAttemptedAt,
    },
    { onConflict: "child_id,objective_id" }
  );

  // Evaluate working-level proposal for this lesson's subject
  const subjectInfo = await resolveLessonSubjectCode(params.supabase, params.lessonId);
  if (!subjectInfo) {
    return { masteryStatus: evaluation.status, proposalCreated: false };
  }

  const { data: workingRow } = await params.supabase
    .from("child_subject_levels")
    .select("working_level")
    .eq("child_id", params.childId)
    .eq("subject_code", subjectInfo.subjectCode)
    .maybeSingle();

  const currentLevel =
    (workingRow?.working_level as GradeLevel | undefined) ?? subjectInfo.lessonLevel;

  const levelIdx = GRADE_LEVEL_SEQUENCE.indexOf(currentLevel);
  const belowLevel = levelIdx > 0 ? GRADE_LEVEL_SEQUENCE[levelIdx - 1] : null;

  const [currentLevelObjectiveIds, belowLevelObjectiveIds, { data: prereqRows }, { data: masteryRows }] =
    await Promise.all([
      fetchObjectiveIdsForSubjectLevel(params.supabase, subjectInfo.subjectCode, currentLevel),
      belowLevel
        ? fetchObjectiveIdsForSubjectLevel(params.supabase, subjectInfo.subjectCode, belowLevel)
        : Promise.resolve([] as string[]),
      params.supabase
        .from("objective_prerequisites")
        .select("objective_id, prerequisite_objective_id"),
      params.supabase
        .from("objective_mastery")
        .select("objective_id, status")
        .eq("child_id", params.childId),
    ]);

  const masteryMap = new Map<string, MasteryStatus>(
    (masteryRows ?? []).map((m) => [m.objective_id as string, m.status as MasteryStatus])
  );

  const proposal = evaluateWorkingLevelProposal({
    subjectCode: subjectInfo.subjectCode,
    currentLevel,
    currentLevelObjectiveIds,
    belowLevelObjectiveIds,
    prerequisiteEdges: (prereqRows ?? []).map((p) => ({
      objectiveId: p.objective_id as string,
      prerequisiteObjectiveId: p.prerequisite_objective_id as string,
    })),
    masteryByObjectiveId: masteryMap,
  });

  if (!proposal) {
    return { masteryStatus: evaluation.status, proposalCreated: false };
  }

  const { data: existingPending } = await params.supabase
    .from("working_level_proposals")
    .select("id")
    .eq("child_id", params.childId)
    .eq("subject_code", subjectInfo.subjectCode)
    .eq("status", "pending")
    .maybeSingle();

  if (existingPending?.id) {
    return { masteryStatus: evaluation.status, proposalCreated: false };
  }

  // Enforce 14-day cooldown for dismissed proposals of the same change
  const { data: recentDismissed } = await params.supabase
    .from("working_level_proposals")
    .select("proposed_level, direction, resolved_at, updated_at")
    .eq("child_id", params.childId)
    .eq("subject_code", subjectInfo.subjectCode)
    .eq("status", "dismissed");

  const dismissedRecords: DismissedProposalRecord[] = (recentDismissed ?? []).map((d) => ({
    proposedLevel: d.proposed_level as GradeLevel,
    direction: d.direction as ProposalDirection,
    resolvedAt: (d.resolved_at as string | null) ?? (d.updated_at as string),
  }));

  if (
    isProposalInDismissalCooldown(
      dismissedRecords,
      proposal.proposedLevel,
      proposal.direction
    )
  ) {
    return { masteryStatus: evaluation.status, proposalCreated: false };
  }

  const { error: propErr } = await params.supabase.from("working_level_proposals").insert({
    child_id: params.childId,
    subject_code: subjectInfo.subjectCode,
    current_level: proposal.currentLevel,
    proposed_level: proposal.proposedLevel,
    direction: proposal.direction,
    reason: proposal.reason,
    status: "pending",
  });

  return {
    masteryStatus: evaluation.status,
    proposalCreated: !propErr,
  };
}
