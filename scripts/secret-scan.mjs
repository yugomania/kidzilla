import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

const PATTERNS = [
  { name: "Google API key (AIza...)", regex: /AIza[0-9A-Za-z_-]{20,}/g },
  { name: "Google Gemini AQ key (AQ....)", regex: /\bAQ\.[0-9A-Za-z_-]{20,}/g },
  { name: "Hugging Face token (hf_...)", regex: /\bhf_[0-9A-Za-z]{20,}\b/g },
  { name: "OpenAI-style key (sk-...)", regex: /\bsk-[A-Za-z0-9_-]{20,}\b/g },
  { name: "JWT / service role token (eyJ...)", regex: /\beyJ[A-Za-z0-9_-]{15,}\.[A-Za-z0-9_-]{15,}\.[A-Za-z0-9_-]{10,}\b/g },
];

const ALLOWLIST_EXACT_VALUES = new Set([
  "AIzaSyTestSecretKeyNeverExpose999",
]);

function getTrackedFiles() {
  const out = execFileSync("git", ["ls-files"], { encoding: "utf8" });
  return out
    .split(/\r?\n/)
    .map((f) => f.trim())
    .filter(Boolean);
}

const findings = [];

for (const relPath of getTrackedFiles()) {
  if (
    relPath.startsWith("node_modules/") ||
    relPath.endsWith(".png") ||
    relPath.endsWith(".woff2") ||
    relPath.endsWith(".ico")
  ) {
    continue;
  }

  const fullPath = path.join(process.cwd(), relPath);
  if (!fs.existsSync(fullPath)) continue;
  const content = fs.readFileSync(fullPath, "utf8");

  if (relPath === ".env.example") {
    for (const [idx, line] of content.split(/\r?\n/).entries()) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const eq = trimmed.indexOf("=");
      if (eq !== -1 && trimmed.slice(eq + 1).trim().length > 0) {
        findings.push(`${relPath}:${idx + 1}: .env.example must contain only empty placeholders (${trimmed.slice(0, eq)}=)`);
      }
    }
  }

  for (const pat of PATTERNS) {
    pat.regex.lastIndex = 0;
    let match;
    while ((match = pat.regex.exec(content)) !== null) {
      if (ALLOWLIST_EXACT_VALUES.has(match[0])) continue;
      findings.push(`${relPath}: matched ${pat.name}`);
    }
  }
}

if (findings.length > 0) {
  console.error("Secret scan failed! Potential secrets or non-empty .env.example values found:");
  for (const f of findings) {
    console.error(` - ${f}`);
  }
  process.exit(1);
}

console.log("Secret scan passed: zero leaked keys or non-empty .env.example values.");
