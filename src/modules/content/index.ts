// Module: content
// Public interface for content pipeline, filters, YouTube discovery, and admin review jobs

export type VideoCandidateStatus =
  | "discovered"
  | "in_review"
  | "approved"
  | "rejected"
  | "stale";

export type VideoCandidateSource = "search" | "manual";

export interface VideoCandidate {
  id: string;
  youtubeId: string;
  lessonId: string;
  channelId: string;
  channelTitle: string;
  title: string;
  durationSeconds: number;
  madeForKids: boolean;
  hasCaptions: boolean;
  embeddable: boolean;
  status: VideoCandidateStatus;
  rejectionReason?: string | null;
  rank?: number | null;
  source: VideoCandidateSource;
  relevanceScore?: number | null;
  ageFitScore?: number | null;
  scoringStatus?: "unscored" | "scored";
  lastRefreshedAt: string;
}

export interface LessonResource {
  id: string;
  lessonId: string;
  primaryYoutubeId: string;
  fallbackYoutubeId?: string | null;
  durationSeconds: number;
  rank: number;
  approvedAt: string;
}

export {
  DAILY_YOUTUBE_QUOTA_LIMIT,
  YOUTUBE_SEARCH_UNIT_COST,
  YOUTUBE_VIDEO_DETAILS_UNIT_COST,
  MIN_VIDEO_DURATION_SECONDS,
  MAX_VIDEO_DURATION_SECONDS,
  METADATA_REFRESH_TTL_HOURS,
  CANDIDATE_METADATA_RETENTION_DAYS,
  YOUTUBE_QUOTA_TIMEZONE,
  SEEDED_PLACEHOLDER_YOUTUBE_IDS,
  isSeededPlaceholderYoutubeId,
  getYouTubeQuotaDateString,
  parseIsoDurationSeconds,
  extractYouTubeVideoId,
  extractYouTubeChannelId,
  evaluateCandidateFilters,
  isApprovedVideoStillValid,
  calculateMaxDiscoverableLessons,
  normalizeSearchQuery,
  type YouTubeVideoMetadata,
  type CandidateFilterResult,
} from "./filters";

export { createYouTubeApiClient, type YouTubeClient } from "./youtube-api";

export {
  getQuotaStatus,
  recordApiUnits,
  runDiscoveryJob,
  addManualCandidate,
  syncLessonResourcesForLesson,
  approveCandidate,
  rejectCandidate,
  reorderLessonCandidates,
  runRevalidationJob,
  type QuotaStatus,
  type DiscoveryJobResult,
  type RevalidationJobResult,
} from "./jobs";

export const CONTENT_MODULE = "content";
