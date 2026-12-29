import type { SupabaseClient } from "@supabase/supabase-js";
import type { AIProviderId, TutorPresetMode } from "@/types/database.types";

export interface CachedTutorReply {
  cacheKey: string;
  replyText: string;
  provider: AIProviderId;
  model: string;
}

export interface TutorResponseCacheStore {
  get(cacheKey: string): Promise<CachedTutorReply | null>;
  set(entry: {
    cacheKey: string;
    lessonId: string;
    mode: TutorPresetMode;
    hintLevel: number;
    questionId?: string;
    promptVersion: string;
    replyText: string;
    provider: AIProviderId;
    model: string;
  }): Promise<void>;
}

/**
 * Only pure preset requests (no freeText) may be read from or written to cache.
 */
export function isCacheableTutorRequest(freeText?: string): boolean {
  return !freeText || freeText.trim().length === 0;
}

export function buildTutorCacheKey(params: {
  lessonId: string;
  mode: TutorPresetMode;
  hintLevel: number;
  questionId?: string;
  promptVersion: string;
  groundingFingerprint?: string;
}): string {
  return [
    params.lessonId,
    params.mode,
    String(params.hintLevel),
    params.questionId ?? "none",
    params.promptVersion,
    ...(params.groundingFingerprint?[params.groundingFingerprint]:[]),
  ].join(":");
}

export class InMemoryTutorCacheStore implements TutorResponseCacheStore {
  private entries = new Map<string, CachedTutorReply>();

  async get(cacheKey: string): Promise<CachedTutorReply | null> {
    return this.entries.get(cacheKey) ?? null;
  }

  async set(entry: {
    cacheKey: string;
    replyText: string;
    provider: AIProviderId;
    model: string;
  }): Promise<void> {
    this.entries.set(entry.cacheKey, {
      cacheKey: entry.cacheKey,
      replyText: entry.replyText,
      provider: entry.provider,
      model: entry.model,
    });
  }

  size(): number {
    return this.entries.size;
  }
}

export function createSupabaseTutorCacheStore(supabase: SupabaseClient): TutorResponseCacheStore {
  return {
    async get(cacheKey: string): Promise<CachedTutorReply | null> {
      const { data } = await supabase
        .from("tutor_response_cache")
        .select("cache_key, reply_text, provider, model")
        .eq("cache_key", cacheKey)
        .maybeSingle();

      if (!data) return null;
      return {
        cacheKey: data.cache_key as string,
        replyText: data.reply_text as string,
        provider: data.provider as AIProviderId,
        model: data.model as string,
      };
    },

    async set(entry): Promise<void> {
      await supabase.from("tutor_response_cache").upsert(
        {
          cache_key: entry.cacheKey,
          lesson_id: entry.lessonId,
          mode: entry.mode,
          hint_level: entry.hintLevel,
          question_id: entry.questionId ?? null,
          prompt_version: entry.promptVersion,
          reply_text: entry.replyText,
          provider: entry.provider,
          model: entry.model,
        },
        { onConflict: "cache_key" }
      );
    },
  };
}
