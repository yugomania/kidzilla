import fs from "node:fs";
import { createAdultEvaluationPacket, createReviewTemplate, evaluateAdultResponses } from "../src/modules/tutor/adult-evaluation";

function main() {
  const args = process.argv.slice(2);
  // Output only to stdout; no network, keys, DB, env file or provider interface.
  if (args.length === 1 && args[0] === "packet") {
    console.log(JSON.stringify(createAdultEvaluationPacket(), null, 2));
  } else if (args.length === 1 && args[0] === "template") {
    console.log(JSON.stringify(createReviewTemplate(), null, 2));
  } else if (args.length === 2 && args[0] === "review") {
    if (fs.statSync(args[1]).size > 250_000) throw Error("Review file too large.");
    const result = evaluateAdultResponses(JSON.parse(fs.readFileSync(args[1], "utf8")));
    console.log(JSON.stringify(result, null, 2));
    if (!result.candidatePassed) process.exitCode = 1;
  } else {
    throw Error("Expected packet, template, or review <private-file>.");
  }
}
try { main(); } catch (error) {
  // Never echo a supplied reply or arbitrary input.
  console.error(error instanceof Error && error.message.startsWith("Every rubric") ? error.message : "Adult evaluation could not complete; check the packet and review file.");
  process.exitCode = 1;
}
