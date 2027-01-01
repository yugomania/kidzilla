// Pure, client-safe helpers for YouTube URL parsing, quota limits, and automatic filters

export const DAILY_YOUTUBE_QUOTA_LIMIT = 8000;
export const YOUTUBE_SEARCH_UNIT_COST = 100;
export const YOUTUBE_VIDEO_DETAILS_UNIT_COST = 1;
export const MIN_VIDEO_DURATION_SECONDS = 60; // 1 minute
export const MAX_VIDEO_DURATION_SECONDS = 720; // 12 minutes
// Current pilot review region only; this is not an international availability claim.
export const VIDEO_REVIEW_REGION = "NG";
export const METADATA_REFRESH_TTL_HOURS = 24;
export const CANDIDATE_METADATA_RETENTION_DAYS = 30;
export const YOUTUBE_QUOTA_TIMEZONE = "America/Los_Angeles";

/**
 * Seeded placeholder primary YouTube IDs from supabase/seed.sql (awaiting real vetted videos).
 */
export const SEEDED_PLACEHOLDER_YOUTUBE_IDS: ReadonlySet<string> = new Set([
  "DR-cfDsHCGA",
  "u9rhjFp3g3U",
  "qftuW2s4Z6w",
  "gIZjrcG9pW0",
  "1F3AycEDksY",
  "UJhy4nL2y7Y",
  "HF3Ua8m4zY0",
  "bXqH5p0w4dE",
  "dpvWbN1x8y0",
  "8jL1zD4w2oU",
]);

export function isSeededPlaceholderYoutubeId(youtubeId: string | null | undefined): boolean {
  return Boolean(youtubeId && SEEDED_PLACEHOLDER_YOUTUBE_IDS.has(youtubeId));
}

/**
 * Returns the YYYY-MM-DD date string in YouTube's quota reset timezone (America/Los_Angeles).
 */
export function getYouTubeQuotaDateString(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: YOUTUBE_QUOTA_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);

  const year = parts.find((p) => p.type === "year")?.value ?? "1970";
  const month = parts.find((p) => p.type === "month")?.value ?? "01";
  const day = parts.find((p) => p.type === "day")?.value ?? "01";
  return `${year}-${month}-${day}`;
}

export interface YouTubeVideoMetadata {
  youtubeId: string;
  channelId: string;
  channelTitle: string;
  title: string;
  durationSeconds: number;
  madeForKids: boolean;
  hasCaptions: boolean;
  embeddable: boolean;
  privacyStatus: string;
  /** Omitting this optional YouTube field denotes no country restriction. */
  regionRestriction?: unknown;
}

export interface CandidateFilterResult {
  passed: boolean;
  reason: string | null;
}

const YOUTUBE_ID_REGEX = /^[A-Za-z0-9_-]{11}$/;
const YOUTUBE_CHANNEL_ID_REGEX = /^UC[A-Za-z0-9_-]{22}$/;

/**
 * Parses an ISO 8601 duration string (e.g. "PT4M15S", "PT1H2M3S", "PT45S") into seconds.
 */
export function parseIsoDurationSeconds(isoDuration: string): number {
  const match = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/i.exec(isoDuration.trim());
  if (!match) return 0;
  const hours = match[1] ? parseInt(match[1], 10) : 0;
  const minutes = match[2] ? parseInt(match[2], 10) : 0;
  const seconds = match[3] ? parseInt(match[3], 10) : 0;
  return hours * 3600 + minutes * 60 + seconds;
}

/**
 * Extracts and validates an 11-character YouTube video ID from a raw ID or YouTube URL.
 * Rejects non-YouTube domains and malformed strings.
 */
export function extractYouTubeVideoId(rawInput: string): string | null {
  const trimmed = rawInput.trim();
  if (!trimmed) return null;

  if (YOUTUBE_ID_REGEX.test(trimmed)) {
    return trimmed;
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(trimmed);
  } catch {
    return null;
  }

  const host = parsedUrl.hostname.toLowerCase().replace(/^www\./, "");
  if (host === "youtu.be") {
    const candidate = parsedUrl.pathname.split("/").filter(Boolean)[0] ?? "";
    return YOUTUBE_ID_REGEX.test(candidate) ? candidate : null;
  }

  if (
    host === "youtube.com" ||
    host === "m.youtube.com" ||
    host === "youtube-nocookie.com"
  ) {
    const vParam = parsedUrl.searchParams.get("v");
    if (vParam && YOUTUBE_ID_REGEX.test(vParam)) {
      return vParam;
    }

    const segments = parsedUrl.pathname.split("/").filter(Boolean);
    if (
      segments.length >= 2 &&
      (segments[0] === "embed" || segments[0] === "shorts" || segments[0] === "live")
    ) {
      return YOUTUBE_ID_REGEX.test(segments[1]) ? segments[1] : null;
    }
  }

  return null;
}

/**
 * Extracts a YouTube channel ID (UC...) from a raw channel ID or youtube.com/channel/UC... URL.
 */
export function extractYouTubeChannelId(rawInput: string): string | null {
  const trimmed = rawInput.trim();
  if (YOUTUBE_CHANNEL_ID_REGEX.test(trimmed)) {
    return trimmed;
  }

  try {
    const parsedUrl = new URL(trimmed);
    const host = parsedUrl.hostname.toLowerCase().replace(/^www\./, "");
    if (host === "youtube.com" || host === "m.youtube.com") {
      const segments = parsedUrl.pathname.split("/").filter(Boolean);
      if (segments[0] === "channel" && segments[1] && YOUTUBE_CHANNEL_ID_REGEX.test(segments[1])) {
        return segments[1];
      }
    }
  } catch {
    return null;
  }

  return null;
}

/**
 * Applies automatic safety & curriculum fit filters per PRD 8.3:
 * - public privacy status
 * - made for kids
 * - embeddable
 * - duration between 1 and 12 minutes (60s..720s)
 * - captions available
 */
export function evaluateCandidateFilters(meta: YouTubeVideoMetadata): CandidateFilterResult {
  if (meta.privacyStatus !== "public") {
    return { passed: false, reason: `Video is not public (${meta.privacyStatus})` };
  }
  if (meta.madeForKids !== true) {
    return { passed: false, reason: "Not marked as Made for Kids" };
  }
  if (meta.embeddable !== true) {
    return { passed: false, reason: "Video is not embeddable" };
  }
  if (!Number.isInteger(meta.durationSeconds) || meta.durationSeconds < MIN_VIDEO_DURATION_SECONDS) {
    return {
      passed: false,
      reason: `Duration under 1 minute (${meta.durationSeconds}s)`,
    };
  }
  if (meta.durationSeconds > MAX_VIDEO_DURATION_SECONDS) {
    return {
      passed: false,
      reason: `Duration over 12 minutes (${meta.durationSeconds}s)`,
    };
  }
  if (meta.hasCaptions !== true) {
    return { passed: false, reason: "Captions are not available" };
  }
  if (!allowsPilotRegion(meta.regionRestriction)) {
    return { passed: false, reason: "Video is restricted in the pilot review region or region data is invalid" };
  }
  return { passed: true, reason: null };
}

/** YouTube reports at most one of allowed/blocked. A contradictory or malformed response fails closed. */
function allowsPilotRegion(restriction: unknown): boolean {
  if (restriction === undefined) return true;
  if (!restriction || typeof restriction !== "object" || Array.isArray(restriction)) return false;
  const { allowed, blocked } = restriction as { allowed?: unknown; blocked?: unknown };
  const countries = (value: unknown): value is string[] =>
    Array.isArray(value) && value.every((code) => typeof code === "string" && /^[A-Z]{2}$/.test(code));
  if (allowed !== undefined && blocked !== undefined) return false;
  if (allowed !== undefined) return countries(allowed) && allowed.includes(VIDEO_REVIEW_REGION);
  if (blocked !== undefined) return countries(blocked) && !blocked.includes(VIDEO_REVIEW_REGION);
  return false;
}

/**
 * Checks whether an already-approved video is still healthy during re-validation.
 */
export function isApprovedVideoStillValid(
  meta: YouTubeVideoMetadata | null | undefined
): { valid: boolean; reason: string | null } {
  if (!meta) {
    return { valid: false, reason: "Video was removed or unavailable" };
  }
  const { passed, reason } = evaluateCandidateFilters(meta);
  return { valid: passed, reason };
}

export function calculateMaxDiscoverableLessons(remainingUnits: number): number {
  const perLessonCost = YOUTUBE_SEARCH_UNIT_COST + YOUTUBE_VIDEO_DETAILS_UNIT_COST;
  if (remainingUnits < perLessonCost) return 0;
  return Math.floor(remainingUnits / perLessonCost);
}

export function normalizeSearchQuery(
  gradeName: string,
  subjectName: string,
  lessonTitle: string
): string {
  const cleanTitle = lessonTitle.replace(/\(sample\)/gi, "").trim();
  return `${gradeName} ${subjectName} ${cleanTitle} for kids`.toLowerCase().replace(/\s+/g, " ");
}
