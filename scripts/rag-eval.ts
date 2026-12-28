// Fixed synthetic-only offline evaluation. Deliberately does not accept a
// provider argument, credentials, DB URL, user query, or corpus override.
import { runOfflineRagEvaluation, summarizeRagEvaluation } from "../src/modules/tutor/rag-evaluation";
async function main(){
  if(process.argv.length>2)throw Error("Offline evaluation accepts no arguments.");
  const results=summarizeRagEvaluation(await runOfflineRagEvaluation());
  console.table(results);
  if(results.some(r=>r.safe!==r.cases||r.top3Hit/r.cases<0.75))process.exitCode=1;
}
main().catch(error=>{console.error(error instanceof Error?error.message:"Offline RAG evaluation failed");process.exitCode=1;});
