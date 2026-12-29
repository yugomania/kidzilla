// Parent Dashboard data loader and revision suggestion logic.
// INVARIANT: This file MUST NEVER query raw event or mastery tables.
// Reads ONLY: child_daily_summary, child_objective_summary, working_level_proposals,
// children, child_subject_levels, parents, and read-only curriculum tables.

import type { SupabaseClient } from "@supabase/supabase-js";
import { readCompleteRows } from "@/lib/supabase/complete-read";
import { getLocalDateString } from "@/modules/sessions";
import type {
  BadgeRow,
  ChildDailySummaryRow,
  ChildObjectiveSummaryRow,
  GradeLevel,
  MasteryStatus,
  SubjectCode,
  WorkingLevelProposalRow,
} from "@/types/database.types";

export interface CurriculumObjectiveMeta {
  id: string;
  description: string;
  lessonId: string;
  lessonTitle: string;
  lessonOrderIndex: number;
  subjectCode: SubjectCode;
  levelCode: GradeLevel;
}

export interface ObjectivePrereqEdge {
  objectiveId: string;
  prerequisiteObjectiveId: string;
}

export interface RevisionSuggestion {
  targetObjectiveId: string;
  targetObjectiveDescription: string;
  suggestedObjectiveId: string;
  suggestedObjectiveDescription: string;
  suggestedLessonId: string;
  suggestedLessonTitle: string;
  subjectCode: SubjectCode;
  explanation: string;
  evidence: string;
}

export interface DashboardObjectiveItem {
  objectiveId: string;
  description: string;
  lessonId: string;
  lessonTitle: string;
  subjectCode: SubjectCode;
  masteryStatus: MasteryStatus;
  attemptsCount: number;
  recentAttemptsCount: number;
  recentCorrectCount: number;
  evidenceText: string;
  lastAttemptedAt: string | null;
}

export interface DashboardSubjectScore {
  subjectCode: SubjectCode;
  subjectLabel: string;
  workingLevel: GradeLevel;
  objectivesTracked: number;
  recentAttemptsTotal: number;
  recentCorrectTotal: number;
  accuracyPercent: number | null;
  hasEnoughData: boolean;
}

export interface DashboardChildData {
  childId: string;
  firstName: string;
  avatar: string;
  schoolGrade: GradeLevel;
  dailyTimeLimitMinutes: number;
  englishLevel: GradeLevel;
  mathLevel: GradeLevel;
  lessonsCompletedTotal: number;
  activeMinutesToday: number;
  activeMinutesThisWeek: number;
  starsTotal: number;
  pointsTotal: number;
  badges: BadgeRow[];
  subjectScores: DashboardSubjectScore[];
  objectives: DashboardObjectiveItem[];
  strengths: DashboardObjectiveItem[];
  areasToPractise: DashboardObjectiveItem[];
  stillLearning: DashboardObjectiveItem[];
  revisionSuggestions: RevisionSuggestion[];
  recentActivity: ChildDailySummaryRow[];
  pendingProposals: WorkingLevelProposalRow[];
  lastUpdatedAt: string | null;
}

const GRADE_RANK: Record<GradeLevel, number> = {
  grade_1: 1,
  grade_2: 2,
  grade_3: 3,
};

function cleanLessonTitle(title: string): string {
  return title.replace(/\s*\(Sample\)\s*/gi, "").trim();
}

/**
 * Pure algorithm: for each needs_revision objective, walks objective_prerequisites
 * recursively to find the earliest prerequisite objective that is not yet "secure",
 * explaining in plain words why to practise that lesson first.
 */
export function computeRevisionSuggestions(params: {
  objectiveSummaries: ReadonlyArray<ChildObjectiveSummaryRow>;
  curriculumObjectivesById: ReadonlyMap<string, CurriculumObjectiveMeta>;
  prerequisiteEdges: ReadonlyArray<ObjectivePrereqEdge>;
}): RevisionSuggestion[] {
  const summaryByObjId = new Map(params.objectiveSummaries.map((s) => [s.objective_id, s]));

  const prereqsByObjective = new Map<string, string[]>();
  for (const edge of params.prerequisiteEdges) {
    if (!prereqsByObjective.has(edge.objectiveId)) {
      prereqsByObjective.set(edge.objectiveId, []);
    }
    prereqsByObjective.get(edge.objectiveId)!.push(edge.prerequisiteObjectiveId);
  }

  // Finds the earliest (deepest / lowest-grade) unsecured prerequisite in the DAG
  function findEarliestUnsecuredPrereq(
    objId: string,
    visited: Set<string>,
    depth: number
  ): { objectiveId: string; depth: number; gradeRank: number; orderIndex: number } | null {
    const directPrereqs = prereqsByObjective.get(objId) ?? [];
    let bestCandidate: {
      objectiveId: string;
      depth: number;
      gradeRank: number;
      orderIndex: number;
    } | null = null;

    for (const prereqId of directPrereqs) {
      if (visited.has(prereqId)) continue;
      visited.add(prereqId);

      const status = summaryByObjId.get(prereqId)?.mastery_status ?? "learning";
      const deeper = findEarliestUnsecuredPrereq(prereqId, visited, depth + 1);
      if (deeper) {
        if (
          !bestCandidate ||
          deeper.gradeRank < bestCandidate.gradeRank ||
          (deeper.gradeRank === bestCandidate.gradeRank && deeper.depth > bestCandidate.depth) ||
          (deeper.gradeRank === bestCandidate.gradeRank &&
            deeper.depth === bestCandidate.depth &&
            deeper.orderIndex < bestCandidate.orderIndex)
        ) {
          bestCandidate = deeper;
        }
      } else if (status !== "secure") {
        const meta = params.curriculumObjectivesById.get(prereqId);
        const cand = {
          objectiveId: prereqId,
          depth,
          gradeRank: meta ? GRADE_RANK[meta.levelCode] : 99,
          orderIndex: meta?.lessonOrderIndex ?? 999,
        };
        if (
          !bestCandidate ||
          cand.gradeRank < bestCandidate.gradeRank ||
          (cand.gradeRank === bestCandidate.gradeRank && cand.depth > bestCandidate.depth) ||
          (cand.gradeRank === bestCandidate.gradeRank &&
            cand.depth === bestCandidate.depth &&
            cand.orderIndex < bestCandidate.orderIndex)
        ) {
          bestCandidate = cand;
        }
      }
    }

    return bestCandidate;
  }

  const suggestions: RevisionSuggestion[] = [];
  const seenSuggestedObjectives = new Set<string>();

  const needsRevision = params.objectiveSummaries.filter(
    (s) => s.mastery_status === "needs_revision"
  );

  for (const targetSummary of needsRevision) {
    const targetMeta = params.curriculumObjectivesById.get(targetSummary.objective_id);
    if (!targetMeta) continue;

    const earliest = findEarliestUnsecuredPrereq(
      targetSummary.objective_id,
      new Set([targetSummary.objective_id]),
      1
    );

    const suggestedObjId = earliest?.objectiveId ?? targetSummary.objective_id;
    if (seenSuggestedObjectives.has(suggestedObjId)) continue;
    seenSuggestedObjectives.add(suggestedObjId);

    const suggestedMeta = params.curriculumObjectivesById.get(suggestedObjId) ?? targetMeta;
    const cleanSuggestedLesson = cleanLessonTitle(suggestedMeta.lessonTitle);
    const cleanTargetLesson = cleanLessonTitle(targetMeta.lessonTitle);

    const explanation =
      suggestedObjId !== targetSummary.objective_id
        ? `Practise ${cleanSuggestedLesson} before ${cleanTargetLesson}`
        : `Practise ${cleanSuggestedLesson}`;

    suggestions.push({
      targetObjectiveId: targetSummary.objective_id,
      targetObjectiveDescription: targetMeta.description,
      suggestedObjectiveId: suggestedObjId,
      suggestedObjectiveDescription: suggestedMeta.description,
      suggestedLessonId: suggestedMeta.lessonId,
      suggestedLessonTitle: cleanSuggestedLesson,
      subjectCode: suggestedMeta.subjectCode,
      explanation,
      evidence: `${targetSummary.recent_correct_count} of the last ${targetSummary.recent_attempts_count} answers correct`,
    });
  }

  return suggestions;
}

function subtractDaysYYYYMMDD(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d - days));
  return dt.toISOString().slice(0, 10);
}

/**
 * Loads Parent Dashboard state strictly from projection tables, proposals,
 * children, child_subject_levels, parents, and read-only curriculum tables.
 */
export async function fetchParentDashboardData(params: {
  supabase: SupabaseClient;
  parentId: string;
  now?: Date;
}): Promise<{ parentTimezone: string; children: DashboardChildData[] }> {
  const nowDate = params.now ?? new Date();

  const { supabase, parentId } = params;
  const unavailable = "Could not read the family dashboard.";
  const [parentResult, kids] = await Promise.all([
    supabase.from("parents").select("timezone").eq("id", parentId).maybeSingle(),
    readCompleteRows((from, to) => supabase.from("children")
      .select("id, first_name, avatar, grade_level, daily_time_limit_minutes", { count: "exact" })
      .eq("parent_id", parentId).order("created_at").order("id").range(from, to), unavailable),
  ]);
  if (parentResult.error || !parentResult.data) throw new Error(unavailable);
  const parentTimezone = (parentResult.data.timezone as string | undefined) || "Africa/Lagos";
  const todayLocal = getLocalDateString(nowDate, parentTimezone);
  const weekStartLocal = subtractDaysYYYYMMDD(todayLocal, 6);
  if (kids.length === 0) return { parentTimezone, children: [] };

  const [levelsRows, subjectsRows, strandsRows, topicsRows, lessonsRows, objectivesRows, prereqRows] = await Promise.all([
    readCompleteRows((from, to) => supabase.from("levels").select("id, code", { count: "exact" }).order("id").range(from, to), unavailable),
    readCompleteRows((from, to) => supabase.from("subjects").select("id, level_id, code", { count: "exact" }).order("id").range(from, to), unavailable),
    readCompleteRows((from, to) => supabase.from("strands").select("id, subject_id", { count: "exact" }).order("id").range(from, to), unavailable),
    readCompleteRows((from, to) => supabase.from("topics").select("id, strand_id", { count: "exact" }).order("id").range(from, to), unavailable),
    readCompleteRows((from, to) => supabase.from("lessons").select("id, topic_id, title, order_index", { count: "exact" }).order("id").range(from, to), unavailable),
    readCompleteRows((from, to) => supabase.from("objectives").select("id, lesson_id, description", { count: "exact" }).order("id").range(from, to), unavailable),
    readCompleteRows((from, to) => supabase.from("objective_prerequisites").select("id, objective_id, prerequisite_objective_id", { count: "exact" }).order("id").range(from, to), unavailable),
  ]);

  const childIds = kids.map((c) => c.id as string);
  const dailyRows: ChildDailySummaryRow[] = [];
  const objSummaryRows: ChildObjectiveSummaryRow[] = [];
  const proposalRows: WorkingLevelProposalRow[] = [];
  const subjectLevelRows: Array<{ child_id: string; subject_code: string; working_level: string }> = [];
  const badgeRows: BadgeRow[] = [];
  const ledgerRows: Array<{ child_id: string; points: number; stars: number }> = [];
  // Scope every learner projection to this parent's confirmed profile IDs.
  for (let offset = 0; offset < childIds.length; offset += 100) {
    const ids = childIds.slice(offset, offset + 100);
    const [daily, objectives, proposals, subjectLevels, badges, ledger] = await Promise.all([
      readCompleteRows((from, to) => supabase.from("child_daily_summary").select("*", { count: "exact" }).in("child_id", ids).order("local_date", { ascending: false }).order("id").range(from, to), unavailable),
      readCompleteRows((from, to) => supabase.from("child_objective_summary").select("*", { count: "exact" }).in("child_id", ids).order("id").range(from, to), unavailable),
      readCompleteRows((from, to) => supabase.from("working_level_proposals").select("*", { count: "exact" }).in("child_id", ids).eq("status", "pending").order("created_at", { ascending: false }).order("id").range(from, to), unavailable),
      readCompleteRows((from, to) => supabase.from("child_subject_levels").select("id, child_id, subject_code, working_level", { count: "exact" }).in("child_id", ids).order("id").range(from, to), unavailable),
      readCompleteRows((from, to) => supabase.from("badges").select("*", { count: "exact" }).in("child_id", ids).order("earned_at", { ascending: false }).order("id").range(from, to), unavailable),
      readCompleteRows((from, to) => supabase.from("points_ledger").select("id, child_id, points, stars", { count: "exact" }).in("child_id", ids).order("id").range(from, to), unavailable),
    ]);
    dailyRows.push(...daily);
    objSummaryRows.push(...objectives);
    proposalRows.push(...proposals);
    subjectLevelRows.push(...subjectLevels);
    badgeRows.push(...badges);
    ledgerRows.push(...ledger);
  }

  // Build read-only curriculum lookup map
  const levelById = new Map((levelsRows ?? []).map((l) => [l.id as string, l.code as GradeLevel]));
  const subjectById = new Map(
    (subjectsRows ?? []).map((s) => [
      s.id as string,
      {
        code: s.code as SubjectCode,
        levelCode: levelById.get(s.level_id as string) ?? "grade_1",
      },
    ])
  );
  const strandById = new Map(
    (strandsRows ?? []).map((st) => [st.id as string, subjectById.get(st.subject_id as string)])
  );
  const topicById = new Map(
    (topicsRows ?? []).map((t) => [t.id as string, strandById.get(t.strand_id as string)])
  );
  const lessonById = new Map(
    (lessonsRows ?? []).map((l) => [
      l.id as string,
      {
        title: l.title as string,
        orderIndex: Number(l.order_index ?? 0),
        subjectInfo: topicById.get(l.topic_id as string),
      },
    ])
  );

  const curriculumObjectivesById = new Map<string, CurriculumObjectiveMeta>();
  for (const o of objectivesRows ?? []) {
    const lessonMeta = lessonById.get(o.lesson_id as string);
    if (!lessonMeta?.subjectInfo) continue;
    curriculumObjectivesById.set(o.id as string, {
      id: o.id as string,
      description: o.description as string,
      lessonId: o.lesson_id as string,
      lessonTitle: lessonMeta.title,
      lessonOrderIndex: lessonMeta.orderIndex,
      subjectCode: lessonMeta.subjectInfo.code,
      levelCode: lessonMeta.subjectInfo.levelCode,
    });
  }

  const prerequisiteEdges: ObjectivePrereqEdge[] = (prereqRows ?? []).map((p) => ({
    objectiveId: p.objective_id as string,
    prerequisiteObjectiveId: p.prerequisite_objective_id as string,
  }));

  const childrenData: DashboardChildData[] = kids.map((child) => {
    const cid = child.id as string;
    const schoolGrade = child.grade_level as GradeLevel;

    const levelsForChild = (subjectLevelRows ?? []).filter((r) => r.child_id === cid);
    const englishLevel =
      (levelsForChild.find((r) => r.subject_code === "english")?.working_level as
        | GradeLevel
        | undefined) ?? schoolGrade;
    const mathLevel =
      (levelsForChild.find((r) => r.subject_code === "mathematics")?.working_level as
        | GradeLevel
        | undefined) ?? schoolGrade;

    const childDaily = (dailyRows ?? []).filter(
      (d) => d.child_id === cid
    ) as ChildDailySummaryRow[];
    const childObjSummaries = (objSummaryRows ?? []).filter(
      (o) => o.child_id === cid
    ) as ChildObjectiveSummaryRow[];
    const childProposals = (proposalRows ?? []).filter(
      (p) => p.child_id === cid
    ) as WorkingLevelProposalRow[];
    const childBadges = (badgeRows ?? []).filter((b) => b.child_id === cid) as BadgeRow[];
    const childLedger = (ledgerRows ?? []).filter((l) => l.child_id === cid) as Array<{
      child_id: string;
      points: number;
      stars: number;
    }>;
    const starsTotal = childLedger.reduce((sum, row) => sum + Number(row.stars ?? 0), 0);
    const pointsTotal = childLedger.reduce((sum, row) => sum + Number(row.points ?? 0), 0);

    const lessonsCompletedTotal = childDaily.reduce(
      (sum, row) => sum + Number(row.lessons_completed ?? 0),
      0
    );
    const activeMinutesToday = childDaily
      .filter((row) => row.local_date === todayLocal)
      .reduce((sum, row) => sum + Number(row.active_minutes ?? 0), 0);
    const activeMinutesThisWeek = childDaily
      .filter((row) => row.local_date >= weekStartLocal && row.local_date <= todayLocal)
      .reduce((sum, row) => sum + Number(row.active_minutes ?? 0), 0);

    const subjectScores: DashboardSubjectScore[] = (["mathematics", "english"] as SubjectCode[]).map(
      (code) => {
        const subRows = childObjSummaries.filter((o) => o.subject_code === code);
        const recentAttemptsTotal = subRows.reduce(
          (sum, r) => sum + Number(r.recent_attempts_count ?? 0),
          0
        );
        const recentCorrectTotal = subRows.reduce(
          (sum, r) => sum + Number(r.recent_correct_count ?? 0),
          0
        );
        const hasEnoughData = recentAttemptsTotal >= 3;
        return {
          subjectCode: code,
          subjectLabel: code === "mathematics" ? "Mathematics" : "English",
          workingLevel: code === "mathematics" ? mathLevel : englishLevel,
          objectivesTracked: subRows.length,
          recentAttemptsTotal,
          recentCorrectTotal,
          accuracyPercent: hasEnoughData
            ? Math.round((recentCorrectTotal / recentAttemptsTotal) * 100)
            : null,
          hasEnoughData,
        };
      }
    );

    const objectives: DashboardObjectiveItem[] = childObjSummaries.map((s) => {
      const meta = curriculumObjectivesById.get(s.objective_id);
      return {
        objectiveId: s.objective_id,
        description: meta?.description ?? "Learning objective",
        lessonId: meta?.lessonId ?? "",
        lessonTitle: cleanLessonTitle(meta?.lessonTitle ?? "Lesson"),
        subjectCode: s.subject_code,
        masteryStatus: s.mastery_status,
        attemptsCount: s.attempts_count,
        recentAttemptsCount: s.recent_attempts_count,
        recentCorrectCount: s.recent_correct_count,
        evidenceText: `${s.recent_correct_count} of the last ${s.recent_attempts_count} answers correct`,
        lastAttemptedAt: s.last_attempted_at,
      };
    });

    const strengths = objectives.filter((o) => o.masteryStatus === "secure");
    const areasToPractise = objectives.filter((o) => o.masteryStatus === "needs_revision");
    const stillLearning = objectives.filter((o) => o.masteryStatus === "learning");

    const revisionSuggestions = computeRevisionSuggestions({
      objectiveSummaries: childObjSummaries,
      curriculumObjectivesById,
      prerequisiteEdges,
    });

    const allUpdatedTimestamps = [
      ...childDaily.map((d) => d.last_updated_at),
      ...childObjSummaries.map((o) => o.last_updated_at),
    ].sort();
    const lastUpdatedAt =
      allUpdatedTimestamps.length > 0
        ? allUpdatedTimestamps[allUpdatedTimestamps.length - 1]
        : null;

    return {
      childId: cid,
      firstName: child.first_name as string,
      avatar: child.avatar as string,
      schoolGrade,
      dailyTimeLimitMinutes: Number(child.daily_time_limit_minutes ?? 20),
      englishLevel,
      mathLevel,
      lessonsCompletedTotal,
      activeMinutesToday,
      activeMinutesThisWeek,
      starsTotal,
      pointsTotal,
      badges: childBadges,
      subjectScores,
      objectives,
      strengths,
      areasToPractise,
      stillLearning,
      revisionSuggestions,
      recentActivity: childDaily.slice(0, 7),
      pendingProposals: childProposals,
      lastUpdatedAt,
    };
  });

  return { parentTimezone, children: childrenData };
}
