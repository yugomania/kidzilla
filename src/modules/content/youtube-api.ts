// Server-only YouTube Data API v3 client.
// YOUTUBE_API_KEY is read strictly on the server and redacted from all error messages.

import {
  parseIsoDurationSeconds,
  YOUTUBE_SEARCH_UNIT_COST,
  YOUTUBE_VIDEO_DETAILS_UNIT_COST,
  type YouTubeVideoMetadata,
} from "./filters";

export interface YouTubeClient {
  searchVideos(params: {
    query: string;
    maxResults?: number;
  }): Promise<{ videoIds: string[]; unitsUsed: number }>;
  getVideoDetails(videoIds: string[]): Promise<{
    items: YouTubeVideoMetadata[];
    unitsUsed: number;
  }>;
}

function redactKey(message: string, apiKey?: string): string {
  let sanitized = message.replace(/([?&]key=)[^&\s]+/gi, "$1[REDACTED]");
  if (apiKey && apiKey.length > 0) {
    sanitized = sanitized.split(apiKey).join("[REDACTED]");
  }
  return sanitized;
}

function getServerApiKey(explicitKey?: string): string {
  if (typeof window !== "undefined") {
    throw new Error("YouTube Data API calls are strictly server-only.");
  }
  const key = explicitKey ?? process.env.YOUTUBE_API_KEY;
  if (!key || !key.trim()) {
    throw new Error("Server YOUTUBE_API_KEY is not configured.");
  }
  return key.trim();
}

interface YouTubeSearchApiResponse {
  items?: Array<{ id?: { videoId?: string } }>;
  error?: { message?: string; code?: number };
}

interface YouTubeVideosApiResponse {
  items?: Array<{
    id?: string;
    snippet?: {
      title?: string;
      channelId?: string;
      channelTitle?: string;
    };
    contentDetails?: {
      duration?: string;
      caption?: string;
      regionRestriction?: unknown;
    };
    status?: {
      privacyStatus?: string;
      embeddable?: boolean;
      madeForKids?: boolean;
    };
  }>;
  error?: { message?: string; code?: number };
}

export function createYouTubeApiClient(options?: {
  apiKey?: string;
  fetchImpl?: typeof fetch;
}): YouTubeClient {
  const fetchFn = options?.fetchImpl ?? fetch;

  return {
    async searchVideos({ query, maxResults = 5 }) {
      const apiKey = getServerApiKey(options?.apiKey);
      const url = new URL("https://www.googleapis.com/youtube/v3/search");
      url.searchParams.set("part", "id");
      url.searchParams.set("type", "video");
      url.searchParams.set("safeSearch", "strict");
      url.searchParams.set("videoEmbeddable", "true");
      url.searchParams.set("maxResults", String(Math.min(10, Math.max(1, maxResults))));
      url.searchParams.set("q", query);
      url.searchParams.set("key", apiKey);

      const res = await fetchFn(url.toString(), { method: "GET" });
      const data = (await res.json()) as YouTubeSearchApiResponse;

      if (!res.ok || data.error) {
        const rawMsg = data.error?.message || `YouTube search failed (${res.status})`;
        throw new Error(redactKey(rawMsg, apiKey));
      }

      const videoIds = (data.items ?? [])
        .map((item) => item.id?.videoId)
        .filter((id): id is string => Boolean(id));

      return {
        videoIds,
        unitsUsed: YOUTUBE_SEARCH_UNIT_COST,
      };
    },

    async getVideoDetails(videoIds: string[]) {
      if (videoIds.length === 0) {
        return { items: [], unitsUsed: 0 };
      }

      const apiKey = getServerApiKey(options?.apiKey);
      const url = new URL("https://www.googleapis.com/youtube/v3/videos");
      url.searchParams.set("part", "snippet,contentDetails,status");
      url.searchParams.set("id", videoIds.slice(0, 50).join(","));
      url.searchParams.set("key", apiKey);

      const res = await fetchFn(url.toString(), { method: "GET" });
      const data = (await res.json()) as YouTubeVideosApiResponse;

      if (!res.ok || data.error) {
        const rawMsg = data.error?.message || `YouTube videos lookup failed (${res.status})`;
        throw new Error(redactKey(rawMsg, apiKey));
      }

      // Store minimal metadata only (no bulk descriptions or thumbnails)
      const items: YouTubeVideoMetadata[] = (data.items ?? [])
        .filter((item) => Boolean(item.id))
        .map((item) => ({
          youtubeId: item.id!,
          channelId: item.snippet?.channelId ?? "unknown",
          channelTitle: item.snippet?.channelTitle ?? "Unknown Channel",
          title: item.snippet?.title ?? "Untitled Video",
          durationSeconds: parseIsoDurationSeconds(item.contentDetails?.duration ?? ""),
          madeForKids: item.status?.madeForKids === true,
          hasCaptions: item.contentDetails?.caption === "true",
          embeddable: item.status?.embeddable === true,
          privacyStatus: item.status?.privacyStatus ?? "unknown",
          regionRestriction: item.contentDetails?.regionRestriction,
        }));

      return {
        items,
        unitsUsed: YOUTUBE_VIDEO_DETAILS_UNIT_COST,
      };
    },
  };
}
