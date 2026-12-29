import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  GeneratedDraftQuestion,
  QuestionGenerationProvider,
  QuestionGenerationRequest,
  QuestionGenerationResult,
} from "./index";

export interface BatchGenerateResult {
  objectivesProcessed: number;
  questionsInserted: number;
  generationSource: "stub" | "ai";
  generationStatus: "unscored" | "scored";
}

/**
 * Generates draft questions per objective for the given lessons (or all lessons if omitted).
 * Runs inside the server-only Tutor Gateway module; never transmits child data.
 */
export async function runBatchGenerateDraftQuestions(params: {
  supabase: SupabaseClient;
  lessonIds?: string[];
  questionsPerObjective?: number;
  provider?: QuestionGenerationProvider;
  generateFn: (
    req: QuestionGenerationRequest,
    provider?: QuestionGenerationProvider
  ) => Promise<QuestionGenerationResult>;
}): Promise<BatchGenerateResult> {
  const countPerObjective = Math.max(1, Math.min(4, params.questionsPerObjective ?? 2));

  let lessonsQuery = params.supabase
    .from("lessons")
    .select("id, topic_id, title, short_explanation")
    .in("publication_state",["draft","legacy"])
    .order("order_index", { ascending: true });

  if (params.lessonIds && params.lessonIds.length > 0) {
    lessonsQuery = lessonsQuery.in("id", params.lessonIds);
  }

  const [{ data: lessons }, { data: topics }, { data: strands }, { data: subjects }, { data: levels }] =
    await Promise.all([
      lessonsQuery,
      params.supabase.from("topics").select("id, strand_id"),
      params.supabase.from("strands").select("id, subject_id"),
      params.supabase.from("subjects").select("id, level_id, name"),
      params.supabase.from("levels").select("id, name"),
    ]);

  const lessonRows = lessons ?? [];
  if (lessonRows.length === 0) {
    return {
      objectivesProcessed: 0,
      questionsInserted: 0,
      generationSource: "stub",
      generationStatus: "unscored",
    };
  }

  const levelMap = new Map((levels ?? []).map((l) => [l.id as string, l.name as string]));
  const subjectMap = new Map(
    (subjects ?? []).map((s) => [
      s.id as string,
      { name: s.name as string, grade: levelMap.get(s.level_id as string) ?? "Grade 1" },
    ])
  );
  const strandMap = new Map(
    (strands ?? []).map((st) => [st.id as string, subjectMap.get(st.subject_id as string)])
  );
  const topicMap = new Map(
    (topics ?? []).map((t) => [t.id as string, strandMap.get(t.strand_id as string)])
  );

  const lessonIdsList = lessonRows.map((l) => l.id as string);
  const { data: objectives } = await params.supabase
    .from("objectives")
    .select("id, lesson_id, description, order_index")
    .in("lesson_id", lessonIdsList)
    .order("order_index", { ascending: true });

  const { data: existingQuestions } = await params.supabase
    .from("questions")
    .select("lesson_id, order_index")
    .in("lesson_id", lessonIdsList);

  const maxOrderByLesson = new Map<string, number>();
  for (const q of existingQuestions ?? []) {
    const lid = q.lesson_id as string;
    maxOrderByLesson.set(
      lid,
      Math.max(maxOrderByLesson.get(lid) ?? 0, (q.order_index as number) ?? 0)
    );
  }

  const lessonMap = new Map(lessonRows.map((l) => [l.id as string, l]));

  let objectivesProcessed = 0;
  let questionsInserted = 0;
  let lastSource: "stub" | "ai" = "stub";
  let lastStatus: "unscored" | "scored" = "unscored";

  for (const obj of objectives ?? []) {
    const lesson = lessonMap.get(obj.lesson_id as string);
    if (!lesson) continue;

    const subjectInfo = topicMap.get(lesson.topic_id as string);

    const generated = await params.generateFn(
      {
        lessonTitle: lesson.title as string,
        lessonExplanation: lesson.short_explanation as string,
        objectiveDescription: obj.description as string,
        subjectName: subjectInfo?.name ?? "Learning",
        gradeLevel: subjectInfo?.grade ?? "Grade 1",
        count: countPerObjective,
      },
      params.provider
    );

    objectivesProcessed += 1;
    lastSource = generated.generationSource;
    lastStatus = generated.generationStatus;

    let nextOrder = (maxOrderByLesson.get(lesson.id as string) ?? 0) + 1;
    const rowsToInsert = generated.questions.map((q: GeneratedDraftQuestion) => {
      const orderIndex = nextOrder++;
      return {
        lesson_id: lesson.id,
        objective_id: obj.id,
        type: q.type,
        prompt: q.prompt,
        options: q.options,
        correct_answer: q.correctAnswer,
        explanation: q.explanation,
        is_assignment: q.isAssignment,
        is_sample: false,
        status: "draft" as const,
        generation_source: generated.generationSource,
        generation_status: generated.generationStatus,
        order_index: orderIndex,
      };
    });

    maxOrderByLesson.set(lesson.id as string, nextOrder - 1);

    if (rowsToInsert.length > 0) {
      const { error: insertErr } = await params.supabase.from("questions").insert(rowsToInsert);
      if (insertErr) {
        throw new Error(`Failed to store generated draft questions: ${insertErr.message}`);
      }
      questionsInserted += rowsToInsert.length;
    }
  }

  return {
    objectivesProcessed,
    questionsInserted,
    generationSource: lastSource,
    generationStatus: lastStatus,
  };
}
