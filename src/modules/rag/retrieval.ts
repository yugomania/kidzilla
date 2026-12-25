/** Pure retrieval foundation; no database, network, or child identifiers. */
export interface CurriculumScope {
  curriculum: string;
  grade: string;
  subject: string;
  lessonId: string;
}
export interface KnowledgeChunk extends CurriculumScope {
  id: string;
  sourceId: string;
  sourceVersion: string;
  text: string;
  status: "draft" | "approved" | "retired";
  purpose: "instruction" | "assessment";
}
export interface RetrievalRequest {
  scope: CurriculumScope;
  query: string;
  limit?: number;
}
export interface RetrievalHit {
  chunk: KnowledgeChunk;
  score: number;
}
export interface KnowledgeRetriever {
  retrieve(request: RetrievalRequest): Promise<RetrievalHit[]>;
}
function terms(text: string): Set<string> {
  return new Set(text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []);
}
/** Baseline lexical ranking for synthetic development fixtures only. */
export function retrieveCurriculum(
  chunks: readonly KnowledgeChunk[],
  request: RetrievalRequest
): RetrievalHit[] {
  const { scope } = request;
  if (!Object.values(scope).every(value => typeof value === "string" && value.trim())) return [];
  const query = terms(request.query);
  if (!query.size) return [];
  const limit = request.limit ?? 3;
  if (!Number.isInteger(limit) || limit < 1 || limit > 10) return [];
  return chunks
    .filter(chunk =>
      chunk.status === "approved" && chunk.purpose === "instruction" &&
      chunk.curriculum === scope.curriculum && chunk.grade === scope.grade &&
      chunk.subject === scope.subject && chunk.lessonId === scope.lessonId &&
      chunk.sourceId.trim() && chunk.sourceVersion.trim() && chunk.text.trim()
    )
    .map(chunk => {
      const words = terms(chunk.text);
      const score = [...query].filter(word => words.has(word)).length / query.size;
      return { chunk, score };
    })
    .filter(hit => hit.score > 0)
    .sort((a, b) => b.score - a.score || a.chunk.id.localeCompare(b.chunk.id))
    .slice(0, limit);
}
