import "server-only";
import type { AIProviderId, AITaskType } from "@/types/database.types";
import {
  getProviderPolicyCatalog,
  TUTOR_PROVIDER_TIMEOUT_MS,
  type ProviderPolicyConfig,
} from "./constants";

export class ProviderConfigurationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ProviderConfigurationError";
  }
}

export class ProviderTimeoutError extends Error {
  constructor(provider: AIProviderId, timeoutMs: number) {
    super(`Provider '${provider}' timed out after ${timeoutMs}ms.`);
    this.name = "ProviderTimeoutError";
  }
}

export interface GatewayTextRequest {
  task: AITaskType;
  systemPrompt: string;
  userPrompt: string;
  jsonMode?: boolean;
  timeoutMs?: number;
  stubText?: string;
}

export interface GatewayTextResponse {
  text: string;
  provider: AIProviderId;
  model: string;
  tokensIn: number;
  tokensOut: number;
  costEstimate: number;
  latencyMs: number;
}

export interface ResolvedProviderRuntime {
  provider: AIProviderId;
  model: string;
  allowChildTraffic: boolean;
  devOnly: boolean;
  isFreeTier: boolean;
  policy: ProviderPolicyConfig;
}

const VALID_PROVIDER_IDS = new Set<AIProviderId>([
  "stub",
  "local",
  "gemini",
  "huggingface",
  "openai",
]);

export function redactProviderSecrets(
  rawMessage: string,
  env: Record<string, string | undefined> = process.env
): string {
  let cleaned = rawMessage
    .replace(/([?&]key=)[^&\s]+/gi, "$1[REDACTED]")
    .replace(/(Bearer\s+)[A-Za-z0-9._-]+/gi, "$1[REDACTED]");

  const secretKeys = [
    env.GEMINI_API_KEY,
    env.OPENAI_API_KEY,
    env.HUGGINGFACE_API_KEY,
    env.YOUTUBE_API_KEY,
  ];
  for (const secret of secretKeys) {
    if (secret && secret.trim().length > 0) {
      cleaned = cleaned.split(secret.trim()).join("[REDACTED]");
    }
  }
  return cleaned;
}

export function resolveConfiguredProviderId(
  task: AITaskType,
  env: Record<string, string | undefined> = process.env
): AIProviderId {
  const raw =
    task === "tutor"
      ? env.TUTOR_PROVIDER
      : task === "scoring"
        ? env.SCORING_PROVIDER
        : env.GENERATION_PROVIDER;

  const trimmed = raw?.trim().toLowerCase() as AIProviderId | undefined;
  if (!trimmed) return "stub";
  if (!VALID_PROVIDER_IDS.has(trimmed)) {
    throw new ProviderConfigurationError(`Invalid provider configured for ${task}: '${trimmed}'.`);
  }
  return trimmed;
}

export function resolveTaskProviderConfig(
  task: AITaskType,
  overrideProvider?: AIProviderId,
  env: Record<string, string | undefined> = process.env
): ResolvedProviderRuntime {
  const providerId = overrideProvider ?? resolveConfiguredProviderId(task, env);
  const catalog = getProviderPolicyCatalog(env);
  const policy = catalog[providerId];

  return {
    provider: providerId,
    model: policy.defaultModel,
    allowChildTraffic: policy.allowChildTraffic,
    devOnly: policy.devOnly,
    isFreeTier: policy.isFreeTier,
    policy,
  };
}

/**
 * Production provider approval & free-tier safety gate:
 * - `local`, `stub`, and free-tier providers are forbidden in production.
 * - `production` refuses EVERY provider unless `TUTOR_APPROVED_PROVIDER` names it explicitly.
 */
export function assertProviderAllowedForEnvironment(
  runtime: Pick<
    ResolvedProviderRuntime,
    "provider" | "allowChildTraffic" | "devOnly" | "isFreeTier"
  >,
  nodeEnv: string | undefined = process.env.NODE_ENV,
  env: Record<string, string | undefined> = process.env
): void {
  if (nodeEnv === "production") {
    if (runtime.devOnly || runtime.isFreeTier || !runtime.allowChildTraffic) {
      throw new ProviderConfigurationError(
        `Refusing to start tutor in production with disallowed/free-tier provider '${runtime.provider}'.`
      );
    }
    const approved = env.TUTOR_APPROVED_PROVIDER?.trim().toLowerCase();
    if (!approved || approved !== runtime.provider) {
      throw new ProviderConfigurationError(
        `Refusing to start tutor in production: TUTOR_APPROVED_PROVIDER ('${approved ?? ""}') does not name '${runtime.provider}'.`
      );
    }
  }
}

export function validateLocalEndpointUrl(rawUrl: string | undefined): string {
  const baseUrl = (rawUrl?.trim() || "http://127.0.0.1:11434/v1").replace(/\/+$/, "");
  const parsed = new URL(baseUrl);
  if (!["localhost", "127.0.0.1", "::1"].includes(parsed.hostname)) {
    throw new ProviderConfigurationError(
      `Local provider may only target localhost/127.0.0.1 (got '${parsed.hostname}').`
    );
  }
  return baseUrl;
}

function estimateTokens(text: string): number {
  return Math.max(1, Math.ceil(text.length / 4));
}

function estimateCostUsd(
  tokensIn: number,
  tokensOut: number,
  costPer1kTokensUsd: number
): number {
  if (costPer1kTokensUsd <= 0) return 0;
  return Number((((tokensIn + tokensOut) / 1000) * costPer1kTokensUsd).toFixed(6));
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number,
  provider: AIProviderId,
  fetchImpl: typeof fetch,
  env: Record<string, string | undefined>
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImpl(url, {
      ...init,
      signal: controller.signal,
    });
    return response;
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      throw new ProviderTimeoutError(provider, timeoutMs);
    }
    const msg = err instanceof Error ? err.message : "Network error";
    throw new Error(redactProviderSecrets(msg, env));
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Single AI Provider Transport Door.
 * Every model call in KidHubby (tutor, video scoring, draft question generation) passes here.
 */
export async function executeGatewayCompletion(
  req: GatewayTextRequest,
  options?: {
    providerOverride?: AIProviderId;
    apiKeyOverride?: string;
    modelOverride?: string;
    fetchImpl?: typeof fetch;
    env?: Record<string, string | undefined>;
    enforceProdChildTrafficCheck?: boolean;
  }
): Promise<GatewayTextResponse> {
  if (typeof window !== "undefined") {
    throw new ProviderConfigurationError("Tutor Gateway provider calls are server-only.");
  }

  const env = options?.env ?? process.env;
  const runtime = resolveTaskProviderConfig(req.task, options?.providerOverride, env);
  const model = options?.modelOverride ?? runtime.model;
  const fetchImpl = options?.fetchImpl ?? fetch;
  const timeoutMs = req.timeoutMs ?? TUTOR_PROVIDER_TIMEOUT_MS;

  if (options?.enforceProdChildTrafficCheck !== false) {
    assertProviderAllowedForEnvironment(runtime, env.NODE_ENV, env);
  }

  const startedAt = Date.now();
  const tokensIn = estimateTokens(`${req.systemPrompt}\n${req.userPrompt}`);

  if (runtime.provider === "stub") {
    const text =
      req.stubText ??
      "Count step by step with your fingers. What small number comes next in this lesson?";
    const tokensOut = estimateTokens(text);
    return {
      text,
      provider: "stub",
      model,
      tokensIn,
      tokensOut,
      costEstimate: 0,
      latencyMs: Math.max(1, Date.now() - startedAt),
    };
  }

  if (runtime.provider === "local") {
    if (env.NODE_ENV === "production") {
      throw new ProviderConfigurationError("Local provider is allowed in development only.");
    }
    const baseUrl = validateLocalEndpointUrl(env.LOCAL_LLM_BASE_URL);
    const res = await fetchWithTimeout(
      `${baseUrl}/chat/completions`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model,
          messages: [
            { role: "system", content: req.systemPrompt },
            { role: "user", content: req.userPrompt },
          ],
          temperature: 0.2,
          max_tokens: 180,
        }),
      },
      timeoutMs,
      "local",
      fetchImpl,
      env
    );
    if (!res.ok) {
      throw new Error(`Local provider returned HTTP ${res.status}`);
    }
    const json = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const text = json.choices?.[0]?.message?.content?.trim() ?? "";
    const tokensOut = estimateTokens(text);
    return {
      text,
      provider: "local",
      model,
      tokensIn,
      tokensOut,
      costEstimate: 0,
      latencyMs: Math.max(1, Date.now() - startedAt),
    };
  }

  if (runtime.provider === "gemini") {
    const apiKey = (options?.apiKeyOverride ?? env.GEMINI_API_KEY)?.trim();
    if (!apiKey) {
      throw new ProviderConfigurationError(
        "Gemini provider requires server-side GEMINI_API_KEY."
      );
    }

    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model
    )}:generateContent?key=${encodeURIComponent(apiKey)}`;

    const res = await fetchWithTimeout(
      endpoint,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: req.systemPrompt }] },
          contents: [{ role: "user", parts: [{ text: req.userPrompt }] }],
          generationConfig: {
            ...(req.jsonMode ? { responseMimeType: "application/json" } : {}),
            maxOutputTokens: 220,
            temperature: 0.2,
          },
        }),
      },
      timeoutMs,
      "gemini",
      fetchImpl,
      env
    );

    if (!res.ok) {
      throw new Error(`Gemini API request failed with HTTP ${res.status}`);
    }

    const json = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
    };
    const text = json.candidates?.[0]?.content?.parts?.[0]?.text?.trim() ?? "";
    const actualIn = json.usageMetadata?.promptTokenCount ?? tokensIn;
    const actualOut = json.usageMetadata?.candidatesTokenCount ?? estimateTokens(text);
    return {
      text,
      provider: "gemini",
      model,
      tokensIn: actualIn,
      tokensOut: actualOut,
      costEstimate: estimateCostUsd(actualIn, actualOut, runtime.policy.estimatedCostPer1kTokensUsd),
      latencyMs: Math.max(1, Date.now() - startedAt),
    };
  }

  if (runtime.provider === "huggingface") {
    const apiKey = (options?.apiKeyOverride ?? env.HUGGINGFACE_API_KEY)?.trim();
    if (!apiKey) {
      throw new ProviderConfigurationError(
        "Hugging Face provider requires server-side HUGGINGFACE_API_KEY."
      );
    }

    const res = await fetchWithTimeout(
      "https://router.huggingface.co/v1/chat/completions",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model,
          messages: [
            { role: "system", content: req.systemPrompt },
            { role: "user", content: req.userPrompt },
          ],
          max_tokens: 180,
          temperature: 0.2,
        }),
      },
      timeoutMs,
      "huggingface",
      fetchImpl,
      env
    );
    if (!res.ok) {
      throw new Error(`Hugging Face API request failed with HTTP ${res.status}`);
    }
    const json = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
      usage?: { prompt_tokens?: number; completion_tokens?: number };
    };
    const text = json.choices?.[0]?.message?.content?.trim() ?? "";
    const actualIn = json.usage?.prompt_tokens ?? tokensIn;
    const actualOut = json.usage?.completion_tokens ?? estimateTokens(text);
    return {
      text,
      provider: "huggingface",
      model,
      tokensIn: actualIn,
      tokensOut: actualOut,
      costEstimate: estimateCostUsd(actualIn, actualOut, runtime.policy.estimatedCostPer1kTokensUsd),
      latencyMs: Math.max(1, Date.now() - startedAt),
    };
  }

  // OpenAI adapter
  const openaiKey = (options?.apiKeyOverride ?? env.OPENAI_API_KEY)?.trim();
  if (!openaiKey) {
    throw new ProviderConfigurationError("OpenAI provider requires server-side OPENAI_API_KEY.");
  }

  const res = await fetchWithTimeout(
    "https://api.openai.com/v1/chat/completions",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${openaiKey}`,
      },
      body: JSON.stringify({
        model,
        messages: [
          { role: "system", content: req.systemPrompt },
          { role: "user", content: req.userPrompt },
        ],
        ...(req.jsonMode ? { response_format: { type: "json_object" } } : {}),
        max_tokens: 220,
        temperature: 0.2,
      }),
    },
    timeoutMs,
    "openai",
    fetchImpl,
    env
  );
  if (!res.ok) {
    throw new Error(`OpenAI API request failed with HTTP ${res.status}`);
  }
  const json = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
    usage?: { prompt_tokens?: number; completion_tokens?: number };
  };
  const text = json.choices?.[0]?.message?.content?.trim() ?? "";
  const actualIn = json.usage?.prompt_tokens ?? tokensIn;
  const actualOut = json.usage?.completion_tokens ?? estimateTokens(text);
  return {
    text,
    provider: "openai",
    model,
    tokensIn: actualIn,
    tokensOut: actualOut,
    costEstimate: estimateCostUsd(actualIn, actualOut, runtime.policy.estimatedCostPer1kTokensUsd),
    latencyMs: Math.max(1, Date.now() - startedAt),
  };
}
