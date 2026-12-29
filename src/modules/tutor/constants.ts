import type { AIProviderId, TutorPresetMode } from "@/types/database.types";

export const TUTOR_DAILY_CHILD_LIMIT = 20;
export const TUTOR_RATE_LIMIT_PER_MINUTE = 6;
export const TUTOR_PROVIDER_TIMEOUT_MS = 8_000;
export const TUTOR_MAX_FREE_TEXT_CHARS = 200;
export const TUTOR_MAX_REPLY_WORDS = 60;
export const TUTOR_MESSAGE_RETENTION_DAYS = 90;
export const TUTOR_FLAG_RETENTION_DAYS = 365; // 12 months without full message content
export const TUTOR_CIRCUIT_BREAKER_THRESHOLD = 3;

export const TUTOR_MODES: readonly TutorPresetMode[] = [
  "hint",
  "explain_simply",
  "example",
  "read_question",
];

export interface ProviderPolicyConfig {
  id: AIProviderId;
  displayName: string;
  allowChildTraffic: boolean;
  devOnly: boolean;
  isFreeTier: boolean;
  defaultModel: string;
  estimatedCostPer1kTokensUsd: number;
  dailySpendCapUsd: number;
}

export function getProviderPolicyCatalog(
  env: Record<string, string | undefined> = process.env
): Record<AIProviderId, ProviderPolicyConfig> {
  const rawCap=env.TUTOR_DAILY_SPEND_CAP_USD?.trim();
  const spendOverride = rawCap ? Number(rawCap) : NaN;
  const customCap = Number.isFinite(spendOverride) && spendOverride >= 0 ? spendOverride : null;
  const huggingfacePaid = env.HUGGINGFACE_PAID_TIER === "true";

  return {
    stub: {
      id: "stub",
      displayName: "Deterministic Stub",
      allowChildTraffic: false,
      devOnly: true,
      isFreeTier: false,
      defaultModel: "stub-v1",
      estimatedCostPer1kTokensUsd: 0,
      dailySpendCapUsd: customCap ?? 0,
    },
    local: {
      id: "local",
      displayName: "Local OpenAI-Compatible (Ollama)",
      allowChildTraffic: false,
      devOnly: true,
      isFreeTier: false,
      defaultModel: env.LOCAL_LLM_MODEL?.trim() || "llama3.2:3b",
      estimatedCostPer1kTokensUsd: 0,
      dailySpendCapUsd: customCap ?? 0,
    },
    gemini: {
      id: "gemini",
      displayName: "Google Gemini Developer API",
      // Developer API terms exclude applications directed at under-18s.
      allowChildTraffic: false,
      devOnly: false,
      isFreeTier: false,
      defaultModel: env.GEMINI_MODEL?.trim() || "gemini-2.0-flash",
      estimatedCostPer1kTokensUsd: 0.0003,
      dailySpendCapUsd: customCap ?? 5,
    },
    huggingface: {
      id: "huggingface",
      displayName: "Hugging Face Inference",
      allowChildTraffic: huggingfacePaid,
      devOnly: false,
      isFreeTier: !huggingfacePaid,
      defaultModel: env.HUGGINGFACE_MODEL?.trim() || "Qwen/Qwen2.5-7B-Instruct",
      estimatedCostPer1kTokensUsd: 0.0005,
      dailySpendCapUsd: customCap ?? 2,
    },
    openai: {
      id: "openai",
      displayName: "OpenAI",
      allowChildTraffic: true,
      devOnly: false,
      isFreeTier: false,
      defaultModel: env.OPENAI_MODEL?.trim() || "gpt-4o-mini",
      estimatedCostPer1kTokensUsd: 0.0006,
      dailySpendCapUsd: customCap ?? 5,
    },
  };
}
