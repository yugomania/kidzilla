// Shared client-safe video policy; no providers, network calls or server-only imports.

export const MIN_VIDEO_DURATION_SECONDS = 60; // 1 minute
export const MAX_VIDEO_DURATION_SECONDS = 720; // 12 minutes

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

