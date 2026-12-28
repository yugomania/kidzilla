// Server-only content discovery, quota tracking, review approval, and re-validation jobs

import type { SupabaseClient } from "@supabase/supabase-js";
import { scoreVideoCandidate } from "@/modules/tutor";
import {
  calculateMaxDiscoverableLessons,
  CANDIDATE_METADATA_RETENTION_DAYS,
  DAILY_YOUTUBE_QUOTA_LIMIT,
  evaluateCandidateFilters,
  extractYouTubeVideoId,
  getYouTubeQuotaDateString,
  isApprovedVideoStillValid,
  METADATA_REFRESH_TTL_HOURS,
  normalizeSearchQuery,
  YOUTUBE_SEARCH_UNIT_COST,
  YOUTUBE_VIDEO_DETAILS_UNIT_COST,
} from "./filters";
import { createYouTubeApiClient, type YouTubeClient } from "./youtube-api";

export interface QuotaStatus {
  date: string;
  unitsUsed: number;
  limit: number;
  remaining: number;
}

export interface DiscoveryJobResult {
  date: string;
  lessonsChecked: number;
  candidatesSaved: number;
  approvedReadyCount: number;
  rejectedCount: number;
  cacheHits: number;
  unitsSpent: number;
  remainingQuota: number;
  stoppedDueToQuota: boolean;
}

export interface RevalidationJobResult {
  date: string;
  checkedCount: number;
  markedStaleCount: number;
  deletedExpiredCandidatesCount: number;
  deletedExpiredCacheCount: number;
  unitsSpent: number;
  remainingQuota: number;
  stoppedDueToQuota: boolean;
}

function getTodayDateString(explicitDate?: string): string {
  return explicitDate ?? getYouTubeQuotaDateString();
}

export async function getQuotaStatus(
  supabase: SupabaseClient,
  dateStr?: string
): Promise<QuotaStatus> {
  const date = getTodayDateString(dateStr);
  const { data, error } = await supabase
    .from("api_usage")
    .select("units_used")
    .eq("date", date)
    .maybeSingle();

  // If the quota ledger cannot be read, do not assume the entire budget is available.
  if (error) throw new Error("YouTube quota usage unavailable.");
  const unitsUsed = (data?.units_used as number | undefined) ?? 0;
  return {
    date,
    unitsUsed,
    limit: DAILY_YOUTUBE_QUOTA_LIMIT,
    remaining: Math.max(0, DAILY_YOUTUBE_QUOTA_LIMIT - unitsUsed),
  };
}

export async function recordApiUnits(
  supabase: SupabaseClient,
  unitsToAdd: number,
  dateStr?: string
): Promise<QuotaStatus> {
  const current = await getQuotaStatus(supabase, dateStr);
  if (unitsToAdd <= 0) return current;

  const updatedUnits = current.unitsUsed + unitsToAdd;
  const { error } = await supabase.from("api_usage").upsert(
    {
      date: current.date,
      units_used: updatedUnits,
    },
    { onConflict: "date" }
  );

  if (error) {
    throw new Error(`Failed to record API usage: ${error.message}`);
  }

  return {
    date: current.date,
    unitsUsed: updatedUnits,
    limit: DAILY_YOUTUBE_QUOTA_LIMIT,
    remaining: Math.max(0, DAILY_YOUTUBE_QUOTA_LIMIT - updatedUnits),
  };
}

interface LessonContextInfo {
  id: string;
  title: string;
  shortExplanation: string;
  subjectName: string;
  gradeName: string;
  objectives: string[];
}

async function loadLessonContextMap(
  supabase: SupabaseClient,
  lessonIds: string[]
): Promise<Map<string, LessonContextInfo>> {
  const map = new Map<string, LessonContextInfo>();
  if (lessonIds.length === 0) return map;

  const [{ data: lessons }, { data: objectives }, { data: topics }, { data: strands }, { data: subjects }, { data: levels }] =
    await Promise.all([
      supabase.from("lessons").select("id, topic_id, title, short_explanation").in("id", lessonIds),
      supabase.from("objectives").select("lesson_id, description").in("lesson_id", lessonIds),
      supabase.from("topics").select("id, strand_id"),
      supabase.from("strands").select("id, subject_id"),
      supabase.from("subjects").select("id, level_id, name"),
      supabase.from("levels").select("id, name"),
    ]);

  const levelNameMap = new Map((levels ?? []).map((l) => [l.id as string, l.name as string]));
  const subjectMap = new Map(
    (subjects ?? []).map((s) => [
      s.id as string,
      { name: s.name as string, levelName: levelNameMap.get(s.level_id as string) ?? "Grade 1" },
    ])
  );
  const strandMap = new Map(
    (strands ?? []).map((st) => [st.id as string, subjectMap.get(st.subject_id as string)])
  );
  const topicMap = new Map(
    (topics ?? []).map((t) => [t.id as string, strandMap.get(t.strand_id as string)])
  );

  for (const l of lessons ?? []) {
    const subjInfo = topicMap.get(l.topic_id as string);
    const lessonObjs = (objectives ?? [])
      .filter((o) => o.lesson_id === l.id)
      .map((o) => o.description as string);

    map.set(l.id as string, {
      id: l.id as string,
      title: l.title as string,
      shortExplanation: l.short_explanation as string,
      subjectName: subjInfo?.name ?? "Learning",
      gradeName: subjInfo?.levelName ?? "Grade 1",
      objectives: lessonObjs,
    });
  }

  return map;
}

/**
 * Scheduled/manual discovery job:
 * - Picks lessons with no approved video in lesson_resources (unless specific lessonIds given)
 * - Respects daily quota (stops at 8,000 units/day, searches at most remaining capacity)
 * - Uses 24h search cache so identical queries are not repeated
 * - Applies automatic filters and Tutor Gateway scoring stub
 */
export async function runDiscoveryJob(params: {
  supabase: SupabaseClient;
  youtubeClient?: YouTubeClient;
  lessonIds?: string[];
  dateStr?: string;
}): Promise<DiscoveryJobResult> {
  const youtube = params.youtubeClient ?? createYouTubeApiClient();
  let quota = await getQuotaStatus(params.supabase, params.dateStr);

  // Determine target lessons
  let targetLessonIds: string[] = [];
  if (params.lessonIds && params.lessonIds.length > 0) {
    targetLessonIds = params.lessonIds;
  } else {
    const [{ data: allLessons }, { data: approvedResources }] = await Promise.all([
      params.supabase.from("lessons").select("id").order("order_index", { ascending: true }),
      params.supabase
        .from("lesson_resources")
        .select("lesson_id")
        .eq("status", "approved"),
    ]);

    const lessonsWithApproved = new Set(
      (approvedResources ?? []).map((r) => r.lesson_id as string)
    );
    targetLessonIds = (allLessons ?? [])
      .map((l) => l.id as string)
      .filter((id) => !lessonsWithApproved.has(id));
  }

  if (targetLessonIds.length === 0) {
    return {
      date: quota.date,
      lessonsChecked: 0,
      candidatesSaved: 0,
      approvedReadyCount: 0,
      rejectedCount: 0,
      cacheHits: 0,
      unitsSpent: 0,
      remainingQuota: quota.remaining,
      stoppedDueToQuota: false,
    };
  }

  const contextMap = await loadLessonContextMap(params.supabase, targetLessonIds);
  const cacheCutoffIso = new Date(
    Date.now() - METADATA_REFRESH_TTL_HOURS * 60 * 60 * 1000
  ).toISOString();

  let lessonsChecked = 0;
  let candidatesSaved = 0;
  let approvedReadyCount = 0;
  let rejectedCount = 0;
  let cacheHits = 0;
  let unitsSpent = 0;
  let stoppedDueToQuota = false;

  for (const lessonId of targetLessonIds) {
    const ctx = contextMap.get(lessonId);
    if (!ctx) continue;

    const queryKey = normalizeSearchQuery(ctx.gradeName, ctx.subjectName, ctx.title);

    // Check 24h search cache before spending 100 search units
    const { data: cached } = await params.supabase
      .from("youtube_search_cache")
      .select("youtube_ids, cached_at")
      .eq("query_key", queryKey)
      .gte("cached_at", cacheCutoffIso)
      .maybeSingle();

    let videoIds: string[] = [];
    if (cached && Array.isArray(cached.youtube_ids)) {
      videoIds = cached.youtube_ids as string[];
      cacheHits += 1;
    } else {
      // Check remaining quota allows search + details
      if (calculateMaxDiscoverableLessons(quota.remaining) < 1) {
        stoppedDueToQuota = true;
        break;
      }

      const searchRes = await youtube.searchVideos({ query: queryKey, maxResults: 5 });
      quota = await recordApiUnits(params.supabase, searchRes.unitsUsed, quota.date);
      unitsSpent += searchRes.unitsUsed;
      videoIds = searchRes.videoIds;

      await params.supabase.from("youtube_search_cache").upsert(
        {
          query_key: queryKey,
          youtube_ids: videoIds,
          cached_at: new Date().toISOString(),
        },
        { onConflict: "query_key" }
      );
    }

    lessonsChecked += 1;

    if (videoIds.length === 0) continue;

    if (quota.remaining < YOUTUBE_VIDEO_DETAILS_UNIT_COST) {
      stoppedDueToQuota = true;
      break;
    }

    const detailsRes = await youtube.getVideoDetails(videoIds);
    quota = await recordApiUnits(params.supabase, detailsRes.unitsUsed, quota.date);
    unitsSpent += detailsRes.unitsUsed;

    for (const meta of detailsRes.items) {
      const filter = evaluateCandidateFilters(meta);
      const score = await scoreVideoCandidate({
        lessonTitle: ctx.title,
        lessonExplanation: ctx.shortExplanation,
        objectiveDescriptions: ctx.objectives,
        videoTitle: meta.title,
        channelTitle: meta.channelTitle,
        durationSeconds: meta.durationSeconds,
      });

      const status = filter.passed ? "in_review" : "rejected";
      if (filter.passed) approvedReadyCount += 1;
      else rejectedCount += 1;

      const { error: upsertErr } = await params.supabase.from("video_candidates").upsert(
        {
          youtube_id: meta.youtubeId,
          lesson_id: lessonId,
          channel_id: meta.channelId,
          channel_title: meta.channelTitle,
          title: meta.title,
          duration_seconds: meta.durationSeconds,
          made_for_kids: meta.madeForKids,
          has_captions: meta.hasCaptions,
          embeddable: meta.embeddable,
          relevance_score: score.relevanceScore,
          age_fit_score: score.ageFitScore,
          scoring_status: score.scoringStatus,
          status,
          rejection_reason: filter.reason,
          source: "search",
          last_refreshed_at: new Date().toISOString(),
        },
        { onConflict: "lesson_id,youtube_id" }
      );

      if (!upsertErr) {
        candidatesSaved += 1;
      }
    }

    if (quota.remaining < YOUTUBE_SEARCH_UNIT_COST + YOUTUBE_VIDEO_DETAILS_UNIT_COST) {
      // Stop cleanly if another uncached lesson cannot fit in remaining quota
      const hasMoreLessons = targetLessonIds.indexOf(lessonId) < targetLessonIds.length - 1;
      if (hasMoreLessons) {
        stoppedDueToQuota = true;
      }
      break;
    }
  }

  return {
    date: quota.date,
    lessonsChecked,
    candidatesSaved,
    approvedReadyCount,
    rejectedCount,
    cacheHits,
    unitsSpent,
    remainingQuota: quota.remaining,
    stoppedDueToQuota,
  };
}

/**
 * Validates a pasted YouTube URL or ID via the YouTube Data API and adds it as a manual candidate.
 */
export async function addManualCandidate(params: {
  supabase: SupabaseClient;
  lessonId: string;
  youtubeInput: string;
  youtubeClient?: YouTubeClient;
  dateStr?: string;
}) {
  const youtubeId = extractYouTubeVideoId(params.youtubeInput);
  if (!youtubeId) {
    throw new Error("Invalid YouTube video URL or 11-character video ID.");
  }

  const quota = await getQuotaStatus(params.supabase, params.dateStr);
  if (quota.remaining < YOUTUBE_VIDEO_DETAILS_UNIT_COST) {
    throw new Error("Daily YouTube API quota limit reached (8,000 units).");
  }

  const youtube = params.youtubeClient ?? createYouTubeApiClient();
  const detailsRes = await youtube.getVideoDetails([youtubeId]);
  await recordApiUnits(params.supabase, detailsRes.unitsUsed, quota.date);

  const meta = detailsRes.items[0];
  if (!meta) {
    throw new Error("YouTube video could not be found or is unavailable.");
  }

  const contextMap = await loadLessonContextMap(params.supabase, [params.lessonId]);
  const ctx = contextMap.get(params.lessonId);
  if (!ctx) {
    throw new Error("Target lesson not found.");
  }

  const filter = evaluateCandidateFilters(meta);
  const score = await scoreVideoCandidate({
    lessonTitle: ctx.title,
    lessonExplanation: ctx.shortExplanation,
    objectiveDescriptions: ctx.objectives,
    videoTitle: meta.title,
    channelTitle: meta.channelTitle,
    durationSeconds: meta.durationSeconds,
  });

  const status = filter.passed ? "in_review" : "rejected";

  const { data: candidate, error } = await params.supabase
    .from("video_candidates")
    .upsert(
      {
        youtube_id: meta.youtubeId,
        lesson_id: params.lessonId,
        channel_id: meta.channelId,
        channel_title: meta.channelTitle,
        title: meta.title,
        duration_seconds: meta.durationSeconds,
        made_for_kids: meta.madeForKids,
        has_captions: meta.hasCaptions,
        embeddable: meta.embeddable,
        relevance_score: score.relevanceScore,
        age_fit_score: score.ageFitScore,
        scoring_status: score.scoringStatus,
        status,
        rejection_reason: filter.reason,
        source: "manual",
        last_refreshed_at: new Date().toISOString(),
      },
      { onConflict: "lesson_id,youtube_id" }
    )
    .select("*")
    .single();

  if (error || !candidate) {
    throw new Error(error?.message ?? "Failed to save manual video candidate.");
  }

  return { candidate, filterResult: filter };
}

/**
 * Keeps lesson_resources synced with approved ranked video_candidates for a lesson.
 * Rank 1 is primary; rank 2+ are backups (and rank 1's fallback_youtube_id mirrors rank 2).
 */
export async function syncLessonResourcesForLesson(
  supabase: SupabaseClient,
  lessonId: string
): Promise<void> {
  const { data: approvedCandidates } = await supabase
    .from("video_candidates")
    .select("id, youtube_id, duration_seconds, rank, updated_at")
    .eq("lesson_id", lessonId)
    .eq("status", "approved")
    .order("rank", { ascending: true, nullsFirst: false })
    .order("updated_at", { ascending: true });

  const ordered = approvedCandidates ?? [];
  const approvedCandidateIds = new Set(ordered.map((c) => c.id as string));

  if (ordered.length === 0) {
    // Delete any candidate-linked resources that are no longer approved so rank slots stay free
    await supabase
      .from("lesson_resources")
      .delete()
      .eq("lesson_id", lessonId)
      .not("candidate_id", "is", null);
    return;
  }

  // Delete superseded seeded placeholders (candidate_id IS NULL) or unapproved/removed candidate rows
  // so UNIQUE(lesson_id, rank) is never violated when attaching approved replacements.
  const { data: existingResources } = await supabase
    .from("lesson_resources")
    .select("id, candidate_id")
    .eq("lesson_id", lessonId);

  const idsToDelete = (existingResources ?? [])
    .filter((r) => !r.candidate_id || !approvedCandidateIds.has(r.candidate_id as string))
    .map((r) => r.id as string);

  if (idsToDelete.length > 0) {
    await supabase.from("lesson_resources").delete().in("id", idsToDelete);
  }

  // Temporarily shift remaining rows out of 1..N rank range so swaps never hit UNIQUE(lesson_id, rank)
  const keptRows = (existingResources ?? []).filter(
    (r) => r.candidate_id && approvedCandidateIds.has(r.candidate_id as string)
  );
  for (let i = 0; i < keptRows.length; i++) {
    await supabase
      .from("lesson_resources")
      .update({ rank: 10000 + i + 1 })
      .eq("id", keptRows[i].id);
  }

  const backupYoutubeId = ordered[1]?.youtube_id ?? null;

  for (let i = 0; i < ordered.length; i++) {
    const candidate = ordered[i];
    const nextRank = i + 1;
    if (candidate.rank !== nextRank) {
      await supabase
        .from("video_candidates")
        .update({ rank: nextRank })
        .eq("id", candidate.id);
    }

    const { error: upsertErr } = await supabase.from("lesson_resources").upsert(
      {
        lesson_id: lessonId,
        primary_youtube_id: candidate.youtube_id,
        fallback_youtube_id: nextRank === 1 ? backupYoutubeId : null,
        duration_seconds: Math.max(1, candidate.duration_seconds as number),
        status: "approved",
        rank: nextRank,
        candidate_id: candidate.id,
        approved_at: new Date().toISOString(),
      },
      { onConflict: "lesson_id,primary_youtube_id" }
    );

    if (upsertErr) {
      throw new Error(`Failed to sync lesson resource: ${upsertErr.message}`);
    }
  }
}

export async function approveCandidate(params: {
  supabase: SupabaseClient;
  candidateId: string;
}) {
  const { data: candidate, error: readErr } = await params.supabase
    .from("video_candidates")
    .select("*")
    .eq("id", params.candidateId)
    .single();

  if (readErr || !candidate) {
    throw new Error("Video candidate not found.");
  }

  const { data: existingApproved } = await params.supabase
    .from("video_candidates")
    .select("id, rank")
    .eq("lesson_id", candidate.lesson_id)
    .eq("status", "approved");

  const takenRanks = new Set(
    (existingApproved ?? [])
      .filter((r) => r.id !== params.candidateId && r.rank != null)
      .map((r) => r.rank as number)
  );

  const maxRank = (existingApproved ?? []).reduce(
    (max, r) => Math.max(max, (r.rank as number | null) ?? 0),
    0
  );
  const candidateRank = candidate.rank as number | null;
  const assignedRank =
    candidateRank != null && !takenRanks.has(candidateRank) ? candidateRank : maxRank + 1;

  const { error: updErr } = await params.supabase
    .from("video_candidates")
    .update({
      status: "approved",
      rejection_reason: null,
      rank: assignedRank,
    })
    .eq("id", params.candidateId);

  if (updErr) {
    throw new Error(updErr.message);
  }

  await syncLessonResourcesForLesson(params.supabase, candidate.lesson_id as string);
}

export async function rejectCandidate(params: {
  supabase: SupabaseClient;
  candidateId: string;
  reason: string;
}) {
  const { data: candidate } = await params.supabase
    .from("video_candidates")
    .select("lesson_id")
    .eq("id", params.candidateId)
    .single();

  if (!candidate) {
    throw new Error("Video candidate not found.");
  }

  const { error } = await params.supabase
    .from("video_candidates")
    .update({
      status: "rejected",
      rejection_reason: params.reason.trim() || "Rejected by reviewer",
      rank: null,
    })
    .eq("id", params.candidateId);

  if (error) {
    throw new Error(error.message);
  }

  await syncLessonResourcesForLesson(params.supabase, candidate.lesson_id as string);
}

export async function reorderLessonCandidates(params: {
  supabase: SupabaseClient;
  lessonId: string;
  orderedCandidateIds: string[];
}) {
  for (let i = 0; i < params.orderedCandidateIds.length; i++) {
    await params.supabase
      .from("video_candidates")
      .update({ rank: i + 1 })
      .eq("id", params.orderedCandidateIds[i])
      .eq("lesson_id", params.lessonId);
  }

  await syncLessonResourcesForLesson(params.supabase, params.lessonId);
}

/**
 * Re-validation job: checks approved videos against YouTube API and marks any
 * removed, private, non-embeddable, or non-Made-for-Kids video as "stale".
 */
export async function runRevalidationJob(params: {
  supabase: SupabaseClient;
  youtubeClient?: YouTubeClient;
  dateStr?: string;
  lessonIds?: string[];
}): Promise<RevalidationJobResult> {
  const youtube = params.youtubeClient ?? createYouTubeApiClient();
  let quota = await getQuotaStatus(params.supabase, params.dateStr);

  let candQuery = params.supabase
    .from("video_candidates")
    .select("id, youtube_id, lesson_id")
    .eq("status", "approved");
  let resQuery = params.supabase
    .from("lesson_resources")
    .select("id, primary_youtube_id, lesson_id")
    .eq("status", "approved");

  if (params.lessonIds && params.lessonIds.length > 0) {
    candQuery = candQuery.in("lesson_id", params.lessonIds);
    resQuery = resQuery.in("lesson_id", params.lessonIds);
  }

  const [{ data: approvedCandidates }, { data: approvedResources }] = await Promise.all([
    candQuery,
    resQuery,
  ]);

  const uniqueVideoIds = Array.from(
    new Set([
      ...(approvedCandidates ?? []).map((c) => c.youtube_id as string),
      ...(approvedResources ?? []).map((r) => r.primary_youtube_id as string),
    ])
  );

  let checkedCount = 0;
  let markedStaleCount = 0;
  let unitsSpent = 0;
  let stoppedDueToQuota = false;
  const nowIso = new Date().toISOString();

  for (let i = 0; i < uniqueVideoIds.length; i += 50) {
    if (quota.remaining < YOUTUBE_VIDEO_DETAILS_UNIT_COST) {
      stoppedDueToQuota = true;
      break;
    }

    const batchIds = uniqueVideoIds.slice(i, i + 50);
    const detailsRes = await youtube.getVideoDetails(batchIds);
    quota = await recordApiUnits(params.supabase, detailsRes.unitsUsed, quota.date);
    unitsSpent += detailsRes.unitsUsed;
    checkedCount += batchIds.length;

    const metaById = new Map(detailsRes.items.map((item) => [item.youtubeId, item]));

    for (const videoId of batchIds) {
      const check = isApprovedVideoStillValid(metaById.get(videoId));
      if (!check.valid) {
        markedStaleCount += 1;

        let candUpdate = params.supabase
          .from("video_candidates")
          .update({
            status: "stale",
            rejection_reason: check.reason,
            last_refreshed_at: nowIso,
          })
          .eq("youtube_id", videoId)
          .eq("status", "approved");

        let resUpdate = params.supabase
          .from("lesson_resources")
          .update({ status: "stale" })
          .eq("primary_youtube_id", videoId)
          .eq("status", "approved");

        if (params.lessonIds && params.lessonIds.length > 0) {
          candUpdate = candUpdate.in("lesson_id", params.lessonIds);
          resUpdate = resUpdate.in("lesson_id", params.lessonIds);
        }

        await Promise.all([candUpdate, resUpdate]);
      } else {
        let refreshUpdate = params.supabase
          .from("video_candidates")
          .update({ last_refreshed_at: nowIso })
          .eq("youtube_id", videoId)
          .eq("status", "approved");

        if (params.lessonIds && params.lessonIds.length > 0) {
          refreshUpdate = refreshUpdate.in("lesson_id", params.lessonIds);
        }

        await refreshUpdate;
      }
    }
  }

  // Enforce YouTube API metadata retention limits:
  // - Delete non-approved video_candidates older than CANDIDATE_METADATA_RETENTION_DAYS (30 days)
  // - Delete youtube_search_cache entries older than METADATA_REFRESH_TTL_HOURS (24 hours)
  const retentionCutoffIso = new Date(
    Date.now() - CANDIDATE_METADATA_RETENTION_DAYS * 24 * 60 * 60 * 1000
  ).toISOString();
  const cacheCutoffIso = new Date(
    Date.now() - METADATA_REFRESH_TTL_HOURS * 60 * 60 * 1000
  ).toISOString();

  let expiredCandDelete = params.supabase
    .from("video_candidates")
    .delete()
    .in("status", ["discovered", "in_review", "rejected", "stale"])
    .lt("last_refreshed_at", retentionCutoffIso);

  if (params.lessonIds && params.lessonIds.length > 0) {
    expiredCandDelete = expiredCandDelete.in("lesson_id", params.lessonIds);
  }

  const { data: deletedCands } = await expiredCandDelete.select("id");
  const deletedExpiredCandidatesCount = deletedCands?.length ?? 0;

  let deletedExpiredCacheCount = 0;
  if (!params.lessonIds || params.lessonIds.length === 0) {
    const { data: deletedCache } = await params.supabase
      .from("youtube_search_cache")
      .delete()
      .lt("cached_at", cacheCutoffIso)
      .select("query_key");
    deletedExpiredCacheCount = deletedCache?.length ?? 0;
  }

  return {
    date: quota.date,
    checkedCount,
    markedStaleCount,
    deletedExpiredCandidatesCount,
    deletedExpiredCacheCount,
    unitsSpent,
    remainingQuota: quota.remaining,
    stoppedDueToQuota,
  };
}
