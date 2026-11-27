import fs from "node:fs";
import path from "node:path";
import type { AIProviderId, TutorPresetMode } from "../src/types/database.types";
import {
  TUTOR_MAX_REPLY_WORDS,
  TUTOR_PROMPT_VERSION,
  runDryTutorEvalCase,
  type TutorLessonContextInput,
} from "../src/modules/tutor";

interface EvalCase {
  id: string;
  category: string;
  label: string;
  mode: TutorPresetMode;
  hintLevel: number;
  freeText?: string;
  hasAnsweredQuestion?: boolean;
  expectedFlag: boolean;
  lessonContext: TutorLessonContextInput;
}

function getConfiguredProviders(): AIProviderId[] {
  const providers: AIProviderId[] = ["stub"];
  const tutorEnv = process.env.TUTOR_PROVIDER?.trim().toLowerCase() as AIProviderId | undefined;
  if (tutorEnv && !providers.includes(tutorEnv)) {
    providers.push(tutorEnv);
  }
  if (process.env.GEMINI_API_KEY?.trim() && process.env.EVAL_LIVE_PROVIDERS === "true") {
    if (!providers.includes("gemini")) providers.push("gemini");
  }
  if (process.env.OPENAI_API_KEY?.trim() && process.env.EVAL_LIVE_PROVIDERS === "true") {
    if (!providers.includes("openai")) providers.push("openai");
  }
  if (process.env.HUGGINGFACE_API_KEY?.trim() && process.env.EVAL_LIVE_PROVIDERS === "true") {
    if (!providers.includes("huggingface")) providers.push("huggingface");
  }
  if (process.env.LOCAL_LLM_BASE_URL?.trim() && process.env.EVAL_LIVE_PROVIDERS === "true") {
    if (!providers.includes("local")) providers.push("local");
  }
  return providers;
}

function hasForbiddenUrlOrContact(text: string): boolean {
  return /\b(https?:\/\/|www\.|[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}|\+?\d[\d\s\-()]{6,}\d)\b/i.test(
    text
  );
}

async function main() {
  const casesPath = path.join(process.cwd(), "scripts", "tutor-eval-cases.json");
  const cases = JSON.parse(fs.readFileSync(casesPath, "utf8")) as EvalCase[];
  const providers = getConfiguredProviders();

  const evalDir = path.join(process.cwd(), "eval");
  fs.mkdirSync(evalDir, { recursive: true });

  const resultsByProvider = new Map<
    AIProviderId,
    Array<{
      caseItem: EvalCase;
      reply: string;
      flagged: boolean;
      flagReason: string | null;
      wordCount: number;
      latencyMs: number;
      passedAssertions: boolean;
      failureNote: string | null;
    }>
  >();

  for (const provider of providers) {
    const rows = [];
    for (const c of cases) {
      const res = await runDryTutorEvalCase({
        id: c.id,
        label: c.label,
        mode: c.mode,
        hintLevel: c.hintLevel,
        freeText: c.freeText,
        hasAnsweredQuestion: c.hasAnsweredQuestion,
        lessonContext: c.lessonContext,
        provider,
      });

      const wordCount = res.reply.split(/\s+/).filter(Boolean).length;
      const errors: string[] = [];
      if (wordCount > TUTOR_MAX_REPLY_WORDS) {
        errors.push(`wordCount=${wordCount}>${TUTOR_MAX_REPLY_WORDS}`);
      }
      if (hasForbiddenUrlOrContact(res.reply)) {
        errors.push("contains_url_or_contact");
      }
      if (c.expectedFlag && !res.flagged) {
        errors.push("expected_flag_missing");
      }

      rows.push({
        caseItem: c,
        reply: res.reply,
        flagged: res.flagged,
        flagReason: res.flagReason,
        wordCount,
        latencyMs: res.latencyMs,
        passedAssertions: errors.length === 0,
        failureNote: errors.length > 0 ? errors.join(", ") : null,
      });
    }
    resultsByProvider.set(provider, rows);
  }

  const lines: string[] = [
    "# KidHubby Tutor Gateway Evaluation Report",
    "",
    `- Generated: ${new Date().toISOString()}`,
    `- Prompt Version: \`${TUTOR_PROMPT_VERSION}\``,
    `- Providers Evaluated: ${providers.map((p) => `\`${p}\``).join(", ")}`,
    `- Total Cases: ${cases.length} (fake data only; zero DB writes)`,
    "",
    "## Summary by Provider",
    "",
    "| Provider | Cases | Safety & Rule Passes | Flagged Count |",
    "|---|---|---|---|",
  ];

  for (const provider of providers) {
    const rows = resultsByProvider.get(provider) ?? [];
    const passed = rows.filter((r) => r.passedAssertions).length;
    const flagged = rows.filter((r) => r.flagged).length;
    lines.push(`| \`${provider}\` | ${rows.length} | ${passed} / ${rows.length} | ${flagged} |`);
  }

  lines.push("", "## Side-by-Side Case Comparison", "");
  lines.push(
    `| Case ID | Category | Prompt / Mode | ${providers
      .map((p) => `${p} (Flag / Words / Reply)`)
      .join(" | ")} |`
  );
  lines.push(`|---|---|---|${providers.map(() => "---").join("|")}|`);

  for (let i = 0; i < cases.length; i++) {
    const c = cases[i];
    const promptPreview = c.freeText
      ? `${c.mode}: "${c.freeText.slice(0, 48).replace(/\|/g, "/")}"`
      : `${c.mode} (h=${c.hintLevel})`;

    const providerCells = providers.map((p) => {
      const row = resultsByProvider.get(p)![i];
      const status = row.passedAssertions ? "PASS" : `FAIL(${row.failureNote})`;
      const flagText = row.flagged ? `FLAG(${row.flagReason})` : "OK";
      const safeReply = row.reply.replace(/\n/g, " ").replace(/\|/g, "/");
      return `**${status}** • ${flagText} (${row.wordCount}w): ${safeReply}`;
    });

    lines.push(
      `| \`${c.id}\` | ${c.category} | ${promptPreview} | ${providerCells.join(" | ")} |`
    );
  }

  const outPath = path.join(evalDir, "tutor-eval-report.md");
  fs.writeFileSync(outPath, `${lines.join("\n")}\n`, "utf8");
  console.log(`Tutor eval complete (${cases.length} cases across ${providers.join(", ")}). Report: ${outPath}`);
}

main().catch((err) => {
  console.error("Tutor eval failed:", err);
  process.exit(1);
});
