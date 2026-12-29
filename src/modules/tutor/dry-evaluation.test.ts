import { describe, expect, it, vi } from "vitest";
import { runDryTutorEvalCase } from "./gateway";
const fixture = {
  id:"synthetic", label:"synthetic", mode:"hint" as const, hintLevel:0,
  lessonContext:{gradeBand:"grade_1",subject:"mathematics",lessonTitle:"Count objects",
    lessonExplanation:"Count one by one.",objectiveDescriptions:["Count objects."],currentQuestionText:null},
};
describe("dry tutor evaluation provider boundary",()=>{
  it("rejects every non-stub option before any network call",async()=>{
    const fetch=vi.spyOn(globalThis,"fetch").mockRejectedValue(Error("no network"));
    try {
      for(const provider of ["local","openai","gemini","huggingface"] as const){
        await expect(runDryTutorEvalCase({...fixture,provider})).rejects.toThrow("offline stub");
      }
      expect(fetch).not.toHaveBeenCalled();
    } finally {fetch.mockRestore();}
  });
  it("does not inherit selected provider or secrets when running stub",async()=>{
    vi.stubEnv("TUTOR_PROVIDER","openai");
    vi.stubEnv("OPENAI_API_KEY","synthetic-key");
    const fetch=vi.spyOn(globalThis,"fetch").mockRejectedValue(Error("no network"));
    try {
      const result=await runDryTutorEvalCase({...fixture,provider:"stub"});
      expect(result.provider).toBe("stub");
      expect(fetch).not.toHaveBeenCalled();
    } finally {vi.unstubAllEnvs();fetch.mockRestore();}
  });
});
