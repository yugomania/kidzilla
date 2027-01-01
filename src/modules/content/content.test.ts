import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { NextRequest } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  calculateMaxDiscoverableLessons,
  CANDIDATE_METADATA_RETENTION_DAYS,
  createYouTubeApiClient,
  DAILY_YOUTUBE_QUOTA_LIMIT,
  evaluateCandidateFilters,
  extractYouTubeVideoId,
  getYouTubeQuotaDateString,
  getQuotaStatus,
  isApprovedVideoStillValid,
  isSeededPlaceholderYoutubeId,
  parseIsoDurationSeconds,
  runDiscoveryJob,
  runRevalidationJob,
  type YouTubeClient,
  type YouTubeVideoMetadata,
} from "./index";
import { POST as cronDiscoverPost } from "@/app/api/cron/discover/route";
import { POST as cronRevalidatePost } from "@/app/api/cron/revalidate/route";
import { scoreVideoCandidate } from "@/modules/tutor";

function makeValidVideo(overrides: Partial<YouTubeVideoMetadata> = {}): YouTubeVideoMetadata {
  return {
    youtubeId: "dQw4w9WgXcQ",
    channelId: "UC1234567890123456789012",
    channelTitle: "Kids Math Lab",
    title: "Counting 1 to 10",
    durationSeconds: 240,
    madeForKids: true,
    hasCaptions: true,
    embeddable: true,
    privacyStatus: "public",
    ...overrides,
  };
}

describe("Content Module - Filters, Manual Links, Quota & Secret Safety", () => {
  it("parses ISO durations and rejects each invalid video filter case", () => {
    expect(parseIsoDurationSeconds("PT4M15S")).toBe(255);
    expect(parseIsoDurationSeconds("PT1H2M3S")).toBe(3723);

    expect(evaluateCandidateFilters(makeValidVideo())).toEqual({
      passed: true,
      reason: null,
    });

    expect(evaluateCandidateFilters(makeValidVideo({ madeForKids: false })).passed).toBe(false);
    expect(evaluateCandidateFilters(makeValidVideo({ embeddable: false })).passed).toBe(false);
    expect(evaluateCandidateFilters(makeValidVideo({ durationSeconds: 59 })).passed).toBe(false);
    expect(evaluateCandidateFilters(makeValidVideo({ durationSeconds: 721 })).passed).toBe(false);
    expect(evaluateCandidateFilters(makeValidVideo({ hasCaptions: false })).passed).toBe(false);
    expect(evaluateCandidateFilters(makeValidVideo({ privacyStatus: "private" })).passed).toBe(
      false
    );
  });

  it("detects stale approved videos when removed, private, non-embeddable, or not made for kids", () => {
    expect(isApprovedVideoStillValid(makeValidVideo()).valid).toBe(true);
    expect(isApprovedVideoStillValid(null).valid).toBe(false);
    expect(isApprovedVideoStillValid(makeValidVideo({ privacyStatus: "private" })).valid).toBe(
      false
    );
    expect(isApprovedVideoStillValid(makeValidVideo({ embeddable: false })).valid).toBe(false);
    expect(isApprovedVideoStillValid(makeValidVideo({ madeForKids: false })).valid).toBe(false);
  });

  it("uses the same caption, duration and Nigeria availability gates at discovery and revalidation", () => {
    for (const invalid of [
      { hasCaptions: false },
      { durationSeconds: 0 },
      { durationSeconds: 59 },
      { durationSeconds: 721 },
      { durationSeconds: Number.NaN },
      { regionRestriction: { allowed: ["US"] } },
      { regionRestriction: { allowed: [] } },
      { regionRestriction: { blocked: ["NG"] } },
      { regionRestriction: { allowed: ["NG"], blocked: ["US"] } },
      { regionRestriction: { blocked: "NG" } },
      { regionRestriction: null },
    ]) {
      expect(evaluateCandidateFilters(makeValidVideo(invalid)).passed).toBe(false);
      expect(isApprovedVideoStillValid(makeValidVideo(invalid)).valid).toBe(false);
    }
    for (const allowed of [
      { regionRestriction: { allowed: ["NG", "US"] } },
      { regionRestriction: { blocked: ["US"] } },
      { regionRestriction: { blocked: [] } },
      {},
    ]) {
      expect(evaluateCandidateFilters(makeValidVideo(allowed)).passed).toBe(true);
      expect(isApprovedVideoStillValid(makeValidVideo(allowed)).valid).toBe(true);
    }
  });

  it("retains region restrictions and fails closed for missing captions or invalid duration from YouTube", async () => {
    const client = createYouTubeApiClient({
      apiKey: "synthetic-test-value",
      fetchImpl: async () => new Response(JSON.stringify({ items: [
        { id:"CI-test0001", contentDetails:{duration:"PT2M",caption:"true",regionRestriction:{blocked:["NG"]}}, status:{privacyStatus:"public",madeForKids:true,embeddable:true} },
        { id:"CI-test0002", contentDetails:{duration:"PT2M"}, status:{privacyStatus:"public",madeForKids:true,embeddable:true} },
        { id:"CI-test0003", contentDetails:{duration:"invalid",caption:"true"}, status:{privacyStatus:"public",madeForKids:true,embeddable:true} },
      ]})),
    });
    const {items} = await client.getVideoDetails(["CI-test0001","CI-test0002","CI-test0003"]);
    expect(items[0].regionRestriction).toEqual({blocked:["NG"]});
    expect(items[1].hasCaptions).toBe(false);
    expect(items[2].durationSeconds).toBe(0);
    expect(items.every((item) => !isApprovedVideoStillValid(item).valid)).toBe(true);
  });

  it("validates pasted YouTube links and IDs and rejects bad links", () => {
    expect(extractYouTubeVideoId("dQw4w9WgXcQ")).toBe("dQw4w9WgXcQ");
    expect(extractYouTubeVideoId("https://www.youtube.com/watch?v=dQw4w9WgXcQ")).toBe(
      "dQw4w9WgXcQ"
    );
    expect(extractYouTubeVideoId("https://youtu.be/dQw4w9WgXcQ")).toBe("dQw4w9WgXcQ");
    expect(extractYouTubeVideoId("https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ")).toBe(
      "dQw4w9WgXcQ"
    );
    expect(extractYouTubeVideoId("https://youtube.com/shorts/dQw4w9WgXcQ")).toBe("dQw4w9WgXcQ");

    expect(extractYouTubeVideoId("not-a-link")).toBeNull();
    expect(extractYouTubeVideoId("https://vimeo.com/123456789")).toBeNull();
    expect(extractYouTubeVideoId("https://evil.example/watch?v=dQw4w9WgXcQ")).toBeNull();
    expect(extractYouTubeVideoId("")).toBeNull();
  });

  it("stops discovery at the 8,000 unit daily quota limit using mocked YouTube API", async () => {
    expect(calculateMaxDiscoverableLessons(DAILY_YOUTUBE_QUOTA_LIMIT)).toBe(79);
    expect(calculateMaxDiscoverableLessons(100)).toBe(0);

    // Simulate 7,895 units already used today -> remaining 105 units -> allows 1 lesson (101 units), stops before lesson 2
    let currentUnits = 7895;
    let searchCalls = 0;
    const savedCandidates: Array<Record<string, unknown>> = [];

    const mockSupabase = {
      from(table: string) {
        if (table === "api_usage") {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({ data: { units_used: currentUnits }, error: null }),
              }),
            }),
            upsert: async (row: { units_used: number }) => {
              currentUnits = row.units_used;
              return { error: null };
            },
          };
        }
        if (table === "lessons") {
          return {
            select: () => ({
              in: async () => ({
                data: [
                  { id: "l1", topic_id: "t1", title: "Lesson 1", short_explanation: "Exp 1" },
                  { id: "l2", topic_id: "t1", title: "Lesson 2", short_explanation: "Exp 2" },
                ],
                error: null,
              }),
              order: async () => ({
                data: [{ id: "l1" }, { id: "l2" }],
                error: null,
              }),
            }),
          };
        }
        if (table === "lesson_resources") {
          return {
            select: () => ({
              eq: async () => ({ data: [], error: null }),
            }),
          };
        }
        if (table === "objectives" || table === "topics" || table === "strands" || table === "subjects" || table === "levels") {
          return {
            select: () => ({
              in: async () => ({ data: [], error: null }),
              then: (cb: (val: { data: unknown[] }) => unknown) => cb({ data: [] }),
            }),
          };
        }
        if (table === "youtube_search_cache") {
          return {
            select: () => ({
              eq: () => ({
                gte: () => ({
                  maybeSingle: async () => ({ data: null, error: null }),
                }),
              }),
            }),
            upsert: async () => ({ error: null }),
          };
        }
        if (table === "video_candidates") {
          return {
            upsert: async (row: Record<string, unknown>) => {
              savedCandidates.push(row);
              return { error: null };
            },
          };
        }
        return {};
      },
    } as unknown as SupabaseClient;

    const mockYoutube: YouTubeClient = {
      async searchVideos() {
        searchCalls += 1;
        return { videoIds: ["dQw4w9WgXcQ"], unitsUsed: 100 };
      },
      async getVideoDetails(ids) {
        return {
          items: ids.map((id) => makeValidVideo({ youtubeId: id })),
          unitsUsed: 1,
        };
      },
    };

    const result = await runDiscoveryJob({
      supabase: mockSupabase,
      youtubeClient: mockYoutube,
      dateStr: "2026-11-25",
    });

    expect(searchCalls).toBe(1);
    expect(result.lessonsChecked).toBe(1);
    expect(result.unitsSpent).toBe(101);
    expect(currentUnits).toBe(7996);
    expect(result.remainingQuota).toBe(4);
    expect(result.stoppedDueToQuota).toBe(true);
    expect(savedCandidates).toHaveLength(1);
    expect(savedCandidates[0].scoring_status).toBe("unscored");
  });

  it("routes AI scoring through the Tutor module stub marked 'unscored'", async () => {
    const score = await scoreVideoCandidate({
      lessonTitle: "Counting 1 to 10",
      lessonExplanation: "Count one by one",
      objectiveDescriptions: ["Count objects from 1 to 10"],
      videoTitle: "Counting Fun",
      channelTitle: "Kids Math",
      durationSeconds: 180,
    });

    expect(score.scoringStatus).toBe("unscored");
    expect(score.relevanceScore).toBe(0.5);
    expect(score.ageFitScore).toBe(0.5);
  });

  it("never exposes YOUTUBE_API_KEY in client components or error messages", async () => {
    const fakeSecret = "AIzaSyTestSecretKeyNeverExpose999";
    const client = createYouTubeApiClient({
      apiKey: fakeSecret,
      fetchImpl: async () =>
        new Response(
          JSON.stringify({
            error: { message: `Request failed for https://example.com?key=${fakeSecret}` },
          }),
          { status: 403 }
        ),
    });

    await expect(client.searchVideos({ query: "math" })).rejects.not.toThrow(fakeSecret);

    const clientDirs = [
      path.join(process.cwd(), "src/app"),
      path.join(process.cwd(), "src/components"),
    ];

    function walkTsFiles(dir: string): string[] {
      const files: string[] = [];
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) files.push(...walkTsFiles(full));
        else if (entry.name.endsWith(".ts") || entry.name.endsWith(".tsx")) files.push(full);
      }
      return files;
    }

    for (const dir of clientDirs) {
      for (const file of walkTsFiles(dir)) {
        const contents = fs.readFileSync(file, "utf8");
        if (contents.includes('"use client"') || contents.includes("'use client'")) {
          expect(contents).not.toContain("YOUTUBE_API_KEY");
          expect(contents).not.toContain("GEMINI_API_KEY");
          expect(contents).not.toContain("OPENAI_API_KEY");
          expect(contents).not.toContain("HUGGINGFACE_API_KEY");
        }
        expect(contents).not.toContain("NEXT_PUBLIC_YOUTUBE_API_KEY");
        expect(contents).not.toContain("NEXT_PUBLIC_GEMINI_API_KEY");
        expect(contents).not.toContain("NEXT_PUBLIC_OPENAI_API_KEY");
        expect(contents).not.toContain("NEXT_PUBLIC_HUGGINGFACE_API_KEY");
      }
    }
  });

  it("refuses all cron route requests when CRON_SECRET is unset or blank", async () => {
    const prevSecret = process.env.CRON_SECRET;
    try {
      delete process.env.CRON_SECRET;
      const reqUnset = new NextRequest("http://127.0.0.1:3000/api/cron/discover", {
        method: "POST",
        headers: { authorization: "Bearer undefined" },
      });
      const resDiscoverUnset = await cronDiscoverPost(reqUnset);
      const resRevalidateUnset = await cronRevalidatePost(reqUnset);
      expect(resDiscoverUnset.status).toBe(503);
      expect(resRevalidateUnset.status).toBe(503);

      process.env.CRON_SECRET = "   ";
      const resDiscoverBlank = await cronDiscoverPost(reqUnset);
      expect(resDiscoverBlank.status).toBe(503);

      process.env.CRON_SECRET = "real-cron-secret";
      const reqWrong = new NextRequest("http://127.0.0.1:3000/api/cron/discover", {
        method: "POST",
        headers: { authorization: "Bearer wrong-secret" },
      });
      const resWrong = await cronDiscoverPost(reqWrong);
      expect(resWrong.status).toBe(401);
    } finally {
      if (prevSecret === undefined) delete process.env.CRON_SECRET;
      else process.env.CRON_SECRET = prevSecret;
    }
  });

  it("aligns api_usage date boundary to midnight Pacific time (America/Los_Angeles)", () => {
    // 2026-11-25 07:59 UTC is 23:59 PST on 2026-11-24; 08:01 UTC is 00:01 PST on 2026-11-25
    expect(getYouTubeQuotaDateString(new Date("2026-11-25T07:59:00.000Z"))).toBe("2026-11-24");
    expect(getYouTubeQuotaDateString(new Date("2026-11-25T08:01:00.000Z"))).toBe("2026-11-25");

    // DST check: 2026-07-01 06:59 UTC is 23:59 PDT on 2026-06-30; 07:01 UTC is 00:01 PDT on 2026-07-01
    expect(getYouTubeQuotaDateString(new Date("2026-07-01T06:59:00.000Z"))).toBe("2026-06-30");
    expect(getYouTubeQuotaDateString(new Date("2026-07-01T07:01:00.000Z"))).toBe("2026-07-01");
  });

  it("identifies seeded placeholder YouTube IDs and purges expired candidate metadata during re-validation", async () => {
    expect(isSeededPlaceholderYoutubeId("DR-cfDsHCGA")).toBe(true);
    expect(isSeededPlaceholderYoutubeId("realVettedId")).toBe(false);
    expect(CANDIDATE_METADATA_RETENTION_DAYS).toBe(30);

    let deletedCandCutoff: string | null = null;
    let deletedCacheCutoff: string | null = null;

    const mockSupabase = {
      from(table: string) {
        if (table === "api_usage") {
          return {
            select: () => ({
              eq: () => ({ maybeSingle: async () => ({ data: { units_used: 0 }, error: null }) }),
            }),
          };
        }
        if (table === "video_candidates") {
          return {
            select: () => ({
              eq: async () => ({ data: [], error: null }),
            }),
            delete: () => ({
              in: () => ({
                lt: (_col: string, cutoff: string) => {
                  deletedCandCutoff = cutoff;
                  return { select: async () => ({ data: [{ id: "expired-1" }], error: null }) };
                },
              }),
            }),
          };
        }
        if (table === "lesson_resources") {
          return {
            select: () => ({
              eq: async () => ({ data: [], error: null }),
            }),
          };
        }
        if (table === "youtube_search_cache") {
          return {
            delete: () => ({
              lt: (_col: string, cutoff: string) => {
                deletedCacheCutoff = cutoff;
                return { select: async () => ({ data: [{ query_key: "old" }], error: null }) };
              },
            }),
          };
        }
        return {};
      },
    } as unknown as SupabaseClient;

    const mockYoutube: YouTubeClient = {
      async searchVideos() {
        return { videoIds: [], unitsUsed: 0 };
      },
      async getVideoDetails() {
        return { items: [], unitsUsed: 0 };
      },
    };

    const reval = await runRevalidationJob({
      supabase: mockSupabase,
      youtubeClient: mockYoutube,
      dateStr: "2026-11-25",
    });

    expect(deletedCandCutoff).not.toBeNull();
    expect(deletedCacheCutoff).not.toBeNull();
    expect(reval.deletedExpiredCandidatesCount).toBe(1);
    expect(reval.deletedExpiredCacheCount).toBe(1);
  });
});


it("fails closed instead of assuming unused quota on a database read error", async () => {
  const supabase = {
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({
      data: null, error: { message: "temporary failure" },
    }) }) }) }),
  } as unknown as SupabaseClient;
  await expect(getQuotaStatus(supabase)).rejects.toThrow("YouTube quota usage unavailable");
});
