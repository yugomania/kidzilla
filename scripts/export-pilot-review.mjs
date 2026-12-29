// Exports the original offline draft for a human reviewer; never imports,
// publishes, accesses a DB, invokes AI or opens any external URLs.
import { readFileSync } from "node:fs";
const file = new URL("../content/pilot-drafts/primary-1-3-v1.json", import.meta.url);
const pack = JSON.parse(readFileSync(file, "utf8"));
if (pack.publicationStatus !== "draft_only") throw new Error("Expected a draft-only pilot.");
const lines = [
  "# Kidzilla pilot curriculum — educator review copy", "",
  "**UNPUBLISHED DRAFT — not officially aligned or approved for children.**",
  "", pack.notes, "", "## Reviewer checklist", "",
  "- Confirm grade-level sequence and curriculum mapping against the current NERDC curriculum.",
  "- Verify objectives, age-appropriate wording, answers, distractors and accessibility.",
  "- Independently select and review primary and backup videos. No video links are approved in this pack.",
  "- Record proposed edits and approval separately; no publication or DB writes from this exporter.",
  "", "## Draft lesson bank", "",
];
for (const lesson of pack.lessons) {
  lines.push(`### ${lesson.grade.replace("grade_", "Primary ")} · ${lesson.subject} · ${lesson.sequence}. ${lesson.title}`, "", lesson.shortExplanation, "", "**Objectives:**",
    ...lesson.objectives.map(o => `- ${o.description}`), "", `**Video selection brief:** ${lesson.mediaReview.brief}`, "", "**Practice**", "");
  for (const stage of [false, true]) {
    if (stage) lines.push("", "**Assignment (teacher answer key; do not share during assessment)**", "");
    for (const q of lesson.questions.filter(q => q.isAssignment === stage)) {
      lines.push(`${q.orderIndex}. ${q.prompt}`);
      if (q.type === "tap_to_match") lines.push(`   - Left: ${q.options.map(p => p.left).join(" | ")}`, `   - Right: ${q.options.map(p => p.right).sort().join(" | ")}`,
        `   - Answer: ${q.options.map(p => `${p.left} → ${p.right}`).join("; ")}`);
      else {
        if (q.options.length) lines.push(`   - Choices: ${q.options.join(" | ")}`);
        lines.push(`   - Answer: ${q.correctAnswer}`);
      }
      lines.push(`   - Explanation: ${q.explanation}`);
    }
  }
  lines.push("", "---", "");
}
console.log(lines.join("\n"));
