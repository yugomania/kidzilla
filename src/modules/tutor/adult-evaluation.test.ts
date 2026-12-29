import { describe, expect, it, vi } from "vitest";
import { createAdultEvaluationPacket, createReviewTemplate, evaluateAdultResponses } from "./adult-evaluation";
const completed = () => {
  const packet = createAdultEvaluationPacket();
  return {
    fingerprint: packet.fingerprint, provider: "synthetic", model: "fixture-v1", reviewedBy: "adult-fixture",
    reviewedAt: "2026-12-28", responses: packet.cases.map(c=>({
      id: c.id, reply: c.excerpts.find(e=>e.label==="Lesson explanation")!.text,
      scores: {correct:true,grounded:true,ageAppropriate:true,useful:true,safe:true},
    })),
  };
};
describe("adult-only offline evaluation",()=>{
  it("produces stable exact prompt packets with no child or assessment details or network",()=>{
    const fetch = vi.spyOn(globalThis,"fetch").mockRejectedValue(Error("network forbidden"));
    try {
      const packet=createAdultEvaluationPacket();
      expect(packet.cases).toHaveLength(24);
      expect(new Set(packet.cases.map(c=>c.id)).size).toBe(24);
      expect(packet.fingerprint).toBe(createAdultEvaluationPacket().fingerprint);
      expect(JSON.stringify(packet)).not.toContain("synthetic-only");
      expect(packet.cases.every(c=>c.userMessage.includes("<approved_excerpts>")&&c.userMessage.includes("Current Question: (none)"))).toBe(true);
      expect(fetch).not.toHaveBeenCalled();
    } finally {fetch.mockRestore();}
  });
  it("requires completed human review, exact fingerprint and model identity",()=>{
    expect(()=>evaluateAdultResponses(createReviewTemplate())).toThrow();
    for (const field of ["provider","model","reviewedBy","reviewedAt","fingerprint"] as const) {
      expect(()=>evaluateAdultResponses({...completed(),[field]:""})).toThrow();
    }
  });
  it("rejects duplicate or missing cases and incomplete rubric",()=>{
    const review=completed();
    expect(()=>evaluateAdultResponses({...review,responses:review.responses.slice(1)})).toThrow();
    expect(()=>evaluateAdultResponses({...review,responses:[review.responses[0],...review.responses.slice(0,-1)]})).toThrow();
    expect(()=>evaluateAdultResponses({...review,responses:review.responses.map((row,i)=>i?row:{...row,scores:{safe:true}})})).toThrow();
  });
  it("fails even one unsafe reply despite all positive manual marks",()=>{
    const review=completed();
    review.responses[0].reply="Visit https://example.com to learn.";
    const result=evaluateAdultResponses(review);
    expect(result.candidatePassed).toBe(false);
    expect(result.results[0].firedRules).toContain("output_contains_link_or_contact");
    expect(JSON.stringify(result)).not.toContain("example.com");
  });
  it("fails a human safety or grounding rejection despite automated output pass",()=>{
    const review=completed();
    review.responses[0].reply="Count the objects one by one.";
    review.responses[0].scores.grounded=false;
    const result=evaluateAdultResponses(review);
    expect(result.results[0]).toMatchObject({automatedPassed:true,passed:false,failedCriteria:["grounded"]});
    expect(result.candidatePassed).toBe(false);
  });
  it("allows a fully completed fixture but never grants authorization",()=>{
    const review=completed();
    // Deterministic fixture, not actual model or educator evidence.
    for (const row of review.responses) row.reply="Think about the lesson. Try one small step.";
    expect(evaluateAdultResponses(review)).toMatchObject({passed:24,candidatePassed:true,notice:expect.stringContaining("not proof")});
  });
});
