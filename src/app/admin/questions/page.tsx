"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button, Card, EmptyState, FeedbackBanner } from "@/components/design";
import { ArrowLeftIcon, CheckIcon, CloseIcon, PlayIcon, PlusIcon } from "@/components/icons";
import { parseTapToMatchPairs, type QuestionType } from "@/modules/assessment";
import type { QuestionRow } from "@/types/database.types";

interface AdminLesson {
  id: string;
  title: string;
  order_index: number;
}

interface AdminObjective {
  id: string;
  lesson_id: string;
  description: string;
  order_index: number;
}

interface QuestionsResponse {
  questions: QuestionRow[];
  lessons: AdminLesson[];
  objectives: AdminObjective[];
}

function formatPairsText(rawOptions: unknown): string {
  return parseTapToMatchPairs(rawOptions)
    .map((p) => `${p.left} = ${p.right}`)
    .join("\n");
}

function parsePairsLines(text: string) {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [left, right] = line.split(/=|->/);
      if (!left || !right) return null;
      return { left: left.trim(), right: right.trim() };
    })
    .filter((p): p is { left: string; right: string } => p !== null);
}

export default function AdminQuestionsPage() {
  const router = useRouter();
  const initialFilterApplied = useRef(false);
  const [data, setData] = useState<QuestionsResponse | null>(null);
  const [statusFilter, setStatusFilter] = useState<string>("draft");
  const [lessonFilter, setLessonFilter] = useState<string>("all");
  const [objectiveFilter, setObjectiveFilter] = useState<string>("all");

  // Create form state
  const [newLessonId, setNewLessonId] = useState<string>("");
  const [newObjectiveId, setNewObjectiveId] = useState<string>("");
  const [newType, setNewType] = useState<QuestionType>("multiple_choice");
  const [newPrompt, setNewPrompt] = useState<string>("");
  const [newOptionsText, setNewOptionsText] = useState<string>("Option A\nOption B\nOption C");
  const [newPairsText, setNewPairsText] = useState<string>("1 + 1 = 2\n2 + 2 = 4\n3 + 2 = 5");
  const [newCorrectAnswer, setNewCorrectAnswer] = useState<string>("Option A");
  const [newExplanation, setNewExplanation] = useState<string>("");
  const [newIsAssignment, setNewIsAssignment] = useState<boolean>(false);

  // Edit state per question
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editPrompt, setEditPrompt] = useState<string>("");
  const [editOptionsText, setEditOptionsText] = useState<string>("");
  const [editAnswer, setEditAnswer] = useState<string>("");
  const [editExplanation, setEditExplanation] = useState<string>("");
  const [rejectDrafts, setRejectDrafts] = useState<Record<string, string>>({});

  const [isLoading, setIsLoading] = useState(true);
  const [isWorking, setIsWorking] = useState(false);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadQuestions = useCallback(async () => {
    setIsLoading(true);
    setErrorMsg(null);
    setData(null);
    try {
      const res = await fetch("/api/admin/questions", { cache: "no-store" });
      if (res.status === 401) {
        router.replace("/auth/login");
        return;
      }
      if (res.status === 403) {
        router.replace("/family");
        return;
      }
      const json = (await res.json()) as QuestionsResponse & { error?: string };
      if (!res.ok) {
        setErrorMsg(json.error ?? "Failed to load questions.");
        return;
      }
      setData(json);
      if (!initialFilterApplied.current) {
        initialFilterApplied.current = true;
        const requested = new URLSearchParams(window.location.search).get("lesson");
        const lesson = json.lessons.find(item => item.id === requested);
        const chosenLesson = lesson ?? json.lessons[0];
        if (lesson) {
          setLessonFilter(lesson.id);
          setStatusFilter("all");
        }
        if (chosenLesson) {
          setNewLessonId(chosenLesson.id);
          setNewObjectiveId(json.objectives.find(objective => objective.lesson_id === chosenLesson.id)?.id ?? "");
        }
      }
    } catch {
      setErrorMsg("Unable to load admin questions.");
    } finally {
      setIsLoading(false);
    }
  }, [router]);

  useEffect(() => {
    void loadQuestions();
  }, [loadQuestions]);

  const lessonMap = useMemo(
    () => new Map((data?.lessons ?? []).map((l) => [l.id, l.title])),
    [data]
  );

  const objectiveMap = useMemo(
    () => new Map((data?.objectives ?? []).map((o) => [o.id, o.description])),
    [data]
  );

  const createLessonObjectives = useMemo(
    () => (data?.objectives ?? []).filter((o) => o.lesson_id === newLessonId),
    [data, newLessonId]
  );

  const filterObjectives = useMemo(
    () =>
      lessonFilter === "all"
        ? data?.objectives ?? []
        : (data?.objectives ?? []).filter((o) => o.lesson_id === lessonFilter),
    [data, lessonFilter]
  );

  const filteredQuestions = useMemo(() => {
    return (data?.questions ?? []).filter((q) => {
      if (statusFilter !== "all" && q.status !== statusFilter) return false;
      if (lessonFilter !== "all" && q.lesson_id !== lessonFilter) return false;
      if (objectiveFilter !== "all" && q.objective_id !== objectiveFilter) return false;
      return true;
    });
  }, [data, statusFilter, lessonFilter, objectiveFilter]);

  const countsByStatus = useMemo(() => {
    const counts = { draft: 0, approved: 0, rejected: 0 };
    for (const q of data?.questions ?? []) {
      if (q.status in counts) {
        counts[q.status as keyof typeof counts] += 1;
      }
    }
    return counts;
  }, [data]);

  const handleGenerateDrafts = async () => {
    setIsWorking(true);
    setNoticeMsg(null);
    setErrorMsg(null);
    try {
      const payload = lessonFilter !== "all" ? { lessonIds: [lessonFilter] } : {};
      const res = await fetch("/api/admin/questions/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(json.error ?? "Failed to generate draft questions.");
      } else {
        setStatusFilter("draft");
        setNoticeMsg(
          `Generated ${json.questionsInserted} draft question(s) across ${json.objectivesProcessed} objective(s) (${json.generationSource}, ${json.generationStatus}).`
        );
        await loadQuestions();
      }
    } catch {
      setErrorMsg("Failed to run question generation.");
    } finally {
      setIsWorking(false);
    }
  };

  const handleCreateQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newLessonId || !newPrompt.trim() || !newExplanation.trim()) return;
    setIsWorking(true);
    setNoticeMsg(null);
    setErrorMsg(null);

    try {
      let options: unknown = [];
      let correctAnswer = newCorrectAnswer.trim();

      if (newType === "multiple_choice") {
        options = newOptionsText
          .split(/\r?\n/)
          .map((s) => s.trim())
          .filter(Boolean);
      } else if (newType === "true_false") {
        options = ["True", "False"];
        if (correctAnswer !== "False") correctAnswer = "True";
      } else if (newType === "tap_to_match") {
        const pairs = parsePairsLines(newPairsText);
        options = pairs;
        correctAnswer = JSON.stringify(pairs);
      }

      const res = await fetch("/api/admin/questions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          lessonId: newLessonId,
          objectiveId: newObjectiveId || null,
          type: newType,
          prompt: newPrompt.trim(),
          options,
          correctAnswer,
          explanation: newExplanation.trim(),
          isAssignment: newIsAssignment,
          status: "draft",
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(json.error ?? "Failed to create question.");
      } else {
        setNewPrompt("");
        setNewExplanation("");
        setStatusFilter("draft");
        setNoticeMsg("Created draft question. Review and approve it when ready.");
        await loadQuestions();
      }
    } catch {
      setErrorMsg("Failed to create question.");
    } finally {
      setIsWorking(false);
    }
  };

  const startEditing = (q: QuestionRow) => {
    setEditingId(q.id);
    setEditPrompt(q.prompt);
    setEditAnswer(q.correct_answer);
    setEditExplanation(q.explanation);
    if (q.type === "tap_to_match") {
      setEditOptionsText(formatPairsText(q.options));
    } else if (Array.isArray(q.options)) {
      setEditOptionsText(q.options.map(String).join("\n"));
    } else {
      setEditOptionsText("");
    }
  };

  const handlePatchQuestion = async (
    id: string,
    payload: Record<string, unknown>,
    successMessage: string
  ) => {
    setIsWorking(true);
    setNoticeMsg(null);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/admin/questions/${encodeURIComponent(id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(json.error ?? "Failed to update question.");
      } else {
        setEditingId(null);
        setNoticeMsg(successMessage);
        await loadQuestions();
      }
    } catch {
      setErrorMsg("Unable to save question update.");
    } finally {
      setIsWorking(false);
    }
  };

  const handleSaveEdit = async (q: QuestionRow) => {
    let options: unknown = q.options;
    let correctAnswer = editAnswer.trim();

    if (q.type === "tap_to_match") {
      const pairs = parsePairsLines(editOptionsText);
      options = pairs;
      correctAnswer = JSON.stringify(pairs);
    } else if (q.type === "multiple_choice") {
      options = editOptionsText
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter(Boolean);
    }

    await handlePatchQuestion(
      q.id,
      {
        type: q.type,
        prompt: editPrompt.trim(),
        options,
        correctAnswer,
        explanation: editExplanation.trim(),
      },
      "Question edits saved."
    );
  };

  if (isLoading) {
    return (
      <div className="flex flex-1 items-center justify-center p-6 bg-cream font-heading text-h2 text-ink">
        Loading Admin Question Queue...
      </div>
    );
  }

  if (!data) {
    return <div className="p-6"><EmptyState title="Question queue unavailable" description={errorMsg ?? "Please reload the question queue."} actionLabel="Try Again" onAction={() => void loadQuestions()} /></div>;
  }

  return (
    <div className="flex flex-col flex-1 p-6 bg-cream min-h-screen space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b-2 border-ink/20">
        <div>
          <h1 className="font-heading text-h1 text-ink">Admin Question Queue</h1>
          <p className="font-body text-caption text-ink-soft">
            Draft ({countsByStatus.draft}) • Approved ({countsByStatus.approved}) • Rejected (
            {countsByStatus.rejected})
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Link href="/admin/content">
            <Button type="button" variant="secondary">
              Content Queue
            </Button>
          </Link>
          <Link href="/family">
            <Button type="button" variant="secondary" icon={<ArrowLeftIcon size={18} />}>
              Family Hub
            </Button>
          </Link>
        </div>
      </header>

      {errorMsg && <FeedbackBanner variant="try_again" message={errorMsg} />}
      {noticeMsg && <FeedbackBanner variant="correct" message={noticeMsg} />}

      {/* Batch Draft Generation & Filters */}
      <Card variant="paper" isParentMode className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-heading text-h2 text-ink">Batch Draft Generation</h2>
            <p className="font-body text-caption text-ink-soft">
              Generates draft questions per objective via the Tutor Gateway (objective &amp; lesson
              text only; zero child data).
            </p>
          </div>
          <Button
            type="button"
            variant="primary"
            disabled={isWorking}
            onClick={handleGenerateDrafts}
            icon={<PlayIcon size={18} />}
          >
            {lessonFilter === "all"
              ? "Generate Drafts (All Lessons)"
              : "Generate Drafts (Selected Lesson)"}
          </Button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t-2 border-ink/10">
          <select
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2 bg-cream border-2 border-ink rounded-sm font-body text-caption text-ink min-h-[48px] focus-ring"
          >
            <option value="draft">Drafts ({countsByStatus.draft})</option>
            <option value="approved">Approved ({countsByStatus.approved})</option>
            <option value="rejected">Rejected ({countsByStatus.rejected})</option>
            <option value="all">All Statuses</option>
          </select>

          <select
            aria-label="Filter by lesson"
            value={lessonFilter}
            onChange={(e) => {
              setLessonFilter(e.target.value);
              setObjectiveFilter("all");
            }}
            className="px-3 py-2 bg-cream border-2 border-ink rounded-sm font-body text-caption text-ink min-h-[48px] focus-ring"
          >
            <option value="all">All Lessons</option>
            {(data?.lessons ?? []).map((l) => (
              <option key={l.id} value={l.id}>
                {l.title}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by objective"
            value={objectiveFilter}
            onChange={(e) => setObjectiveFilter(e.target.value)}
            className="px-3 py-2 bg-cream border-2 border-ink rounded-sm font-body text-caption text-ink min-h-[48px] focus-ring"
          >
            <option value="all">All Objectives</option>
            {filterObjectives.map((o) => (
              <option key={o.id} value={o.id}>
                {o.description}
              </option>
            ))}
          </select>
        </div>
      </Card>

      {/* Create Question by Hand */}
      <Card variant="paper" isParentMode className="space-y-4">
        <h2 className="font-heading text-h2 text-ink">Create Question by Hand</h2>
        <form onSubmit={handleCreateQuestion} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label
                htmlFor="new-q-lesson"
                className="block font-heading text-caption uppercase text-ink mb-1"
              >
                Lesson
              </label>
              <select
                id="new-q-lesson"
                value={newLessonId}
                onChange={(e) => {
                  const lid = e.target.value;
                  setNewLessonId(lid);
                  const first = (data?.objectives ?? []).find((o) => o.lesson_id === lid);
                  setNewObjectiveId(first?.id ?? "");
                }}
                className="w-full px-3 py-2 bg-cream border-2 border-ink rounded-sm font-body text-caption text-ink min-h-[48px] focus-ring"
              >
                {(data?.lessons ?? []).map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.title}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="new-q-objective"
                className="block font-heading text-caption uppercase text-ink mb-1"
              >
                Objective
              </label>
              <select
                id="new-q-objective"
                value={newObjectiveId}
                onChange={(e) => setNewObjectiveId(e.target.value)}
                className="w-full px-3 py-2 bg-cream border-2 border-ink rounded-sm font-body text-caption text-ink min-h-[48px] focus-ring"
              >
                <option value="">None</option>
                {createLessonObjectives.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.description}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="new-q-type"
                className="block font-heading text-caption uppercase text-ink mb-1"
              >
                Question Type
              </label>
              <select
                id="new-q-type"
                value={newType}
                onChange={(e) => {
                  const t = e.target.value as QuestionType;
                  setNewType(t);
                  if (t === "true_false") setNewCorrectAnswer("True");
                  else if (t === "number_entry") setNewCorrectAnswer("5");
                }}
                className="w-full px-3 py-2 bg-cream border-2 border-ink rounded-sm font-body text-caption text-ink min-h-[48px] focus-ring"
              >
                <option value="multiple_choice">Multiple Choice</option>
                <option value="true_false">True / False</option>
                <option value="tap_to_match">Tap to Match (Pairs)</option>
                <option value="number_entry">Number Entry</option>
              </select>
            </div>
          </div>

          <div>
            <label
              htmlFor="new-q-prompt"
              className="block font-heading text-caption uppercase text-ink mb-1"
            >
              Prompt
            </label>
            <input
              id="new-q-prompt"
              type="text"
              value={newPrompt}
              onChange={(e) => setNewPrompt(e.target.value)}
              placeholder="Write the question for the child..."
              required
              className="w-full px-3 py-2 bg-cream border-2 border-ink rounded-sm font-body text-body text-ink min-h-[48px] focus-ring"
            />
          </div>

          {newType === "multiple_choice" && (
            <div>
              <label
                htmlFor="new-q-options"
                className="block font-heading text-caption uppercase text-ink mb-1"
              >
                Options (one per line)
              </label>
              <textarea
                id="new-q-options"
                rows={3}
                value={newOptionsText}
                onChange={(e) => setNewOptionsText(e.target.value)}
                className="w-full px-3 py-2 bg-cream border-2 border-ink rounded-sm font-body text-caption text-ink focus-ring"
              />
            </div>
          )}

          {newType === "tap_to_match" && (
            <div>
              <label
                htmlFor="new-q-pairs"
                className="block font-heading text-caption uppercase text-ink mb-1"
              >
                Match Pairs (one per line: Left = Right)
              </label>
              <textarea
                id="new-q-pairs"
                rows={3}
                value={newPairsText}
                onChange={(e) => setNewPairsText(e.target.value)}
                className="w-full px-3 py-2 bg-cream border-2 border-ink rounded-sm font-body text-caption text-ink focus-ring"
              />
            </div>
          )}

          {newType !== "tap_to_match" && (
            <div>
              <label
                htmlFor="new-q-answer"
                className="block font-heading text-caption uppercase text-ink mb-1"
              >
                Correct Answer
              </label>
              <input
                id="new-q-answer"
                type="text"
                value={newCorrectAnswer}
                onChange={(e) => setNewCorrectAnswer(e.target.value)}
                required
                className="w-full px-3 py-2 bg-cream border-2 border-ink rounded-sm font-body text-caption text-ink min-h-[48px] focus-ring"
              />
            </div>
          )}

          <div>
            <label
              htmlFor="new-q-explanation"
              className="block font-heading text-caption uppercase text-ink mb-1"
            >
              Kind Feedback / Explanation
            </label>
            <input
              id="new-q-explanation"
              type="text"
              value={newExplanation}
              onChange={(e) => setNewExplanation(e.target.value)}
              placeholder="Short encouraging explanation shown after answering"
              required
              className="w-full px-3 py-2 bg-cream border-2 border-ink rounded-sm font-body text-caption text-ink min-h-[48px] focus-ring"
            />
          </div>

          <label className="inline-flex items-center gap-2 font-body text-caption text-ink cursor-pointer">
            <input
              type="checkbox"
              checked={newIsAssignment}
              onChange={(e) => setNewIsAssignment(e.target.checked)}
              className="w-5 h-5"
            />
            <span>Use in lesson assignment (otherwise practice)</span>
          </label>

          <div>
            <Button
              type="submit"
              variant="primary"
              disabled={isWorking}
              icon={<PlusIcon size={18} />}
            >
              Add Draft Question
            </Button>
          </div>
        </form>
      </Card>

      {/* Question Review List */}
      <section aria-label="Questions review list" className="space-y-4">
        <h2 className="font-heading text-h2 text-ink">
          Questions ({filteredQuestions.length})
        </h2>

        {filteredQuestions.length === 0 ? (
          <Card variant="paper" isParentMode>
            <p className="font-body text-body text-ink-soft">
              No questions match this filter. Generate drafts or create one above.
            </p>
          </Card>
        ) : (
          filteredQuestions.map((q) => {
            const lessonTitle = lessonMap.get(q.lesson_id) ?? "Lesson";
            const objTitle = q.objective_id ? objectiveMap.get(q.objective_id) : "No objective";
            const isEditing = editingId === q.id;
            const rejectDraft = rejectDrafts[q.id] ?? "";

            return (
              <Card key={q.id} variant="paper" isParentMode className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap gap-2">
                    <span
                      className={`px-2.5 py-0.5 border-2 border-ink rounded-full font-heading text-caption ${
                        q.status === "approved"
                          ? "bg-leaf"
                          : q.status === "rejected"
                            ? "bg-coral-tint"
                            : "bg-sun-tint"
                      }`}
                    >
                      {q.status.toUpperCase()}
                    </span>
                    <span className="px-2.5 py-0.5 bg-cream border-2 border-ink rounded-full font-heading text-caption">
                      {q.type}
                    </span>
                    <span className="px-2.5 py-0.5 bg-teal-tint border-2 border-ink rounded-full font-heading text-caption">
                      {q.is_assignment ? "Assignment" : "Practice"}
                    </span>
                    <span className="px-2.5 py-0.5 bg-sun-tint border-2 border-ink rounded-full font-heading text-caption">
                      {q.generation_source} / {q.generation_status}
                    </span>
                  </div>

                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => (isEditing ? setEditingId(null) : startEditing(q))}
                  >
                    {isEditing ? "Cancel Edit" : "Edit"}
                  </Button>
                </div>

                <p className="font-body text-caption text-ink-soft">
                  Lesson: <strong>{lessonTitle}</strong> • Objective: <strong>{objTitle}</strong>
                </p>

                {isEditing ? (
                  <div className="space-y-3 p-3 bg-cream border-2 border-ink rounded-sm">
                    <input
                      type="text"
                      aria-label="Edit prompt"
                      value={editPrompt}
                      onChange={(e) => setEditPrompt(e.target.value)}
                      className="w-full px-3 py-2 bg-paper border-2 border-ink rounded-sm font-body text-body text-ink min-h-[48px] focus-ring"
                    />
                    {(q.type === "multiple_choice" || q.type === "tap_to_match") && (
                      <textarea
                        aria-label="Edit options or pairs"
                        rows={3}
                        value={editOptionsText}
                        onChange={(e) => setEditOptionsText(e.target.value)}
                        className="w-full px-3 py-2 bg-paper border-2 border-ink rounded-sm font-body text-caption text-ink focus-ring"
                      />
                    )}
                    {q.type !== "tap_to_match" && (
                      <input
                        type="text"
                        aria-label="Edit correct answer"
                        value={editAnswer}
                        onChange={(e) => setEditAnswer(e.target.value)}
                        className="w-full px-3 py-2 bg-paper border-2 border-ink rounded-sm font-body text-caption text-ink min-h-[48px] focus-ring"
                      />
                    )}
                    <input
                      type="text"
                      aria-label="Edit explanation"
                      value={editExplanation}
                      onChange={(e) => setEditExplanation(e.target.value)}
                      className="w-full px-3 py-2 bg-paper border-2 border-ink rounded-sm font-body text-caption text-ink min-h-[48px] focus-ring"
                    />
                    <Button
                      type="button"
                      variant="primary"
                      disabled={isWorking}
                      onClick={() => handleSaveEdit(q)}
                    >
                      Save Edits
                    </Button>
                  </div>
                ) : (
                  <div className="space-y-1">
                    <h3 className="font-heading text-h2 text-ink">{q.prompt}</h3>
                    {q.type === "tap_to_match" ? (
                      <p className="font-body text-caption text-ink-soft">
                        Pairs:{" "}
                        {parseTapToMatchPairs(q.options)
                          .map((p) => `${p.left} -> ${p.right}`)
                          .join(" | ")}
                      </p>
                    ) : (
                      <p className="font-body text-caption text-ink-soft">
                        Options:{" "}
                        {Array.isArray(q.options) && q.options.length > 0
                          ? q.options.join(" | ")
                          : "(number keypad)"}{" "}
                        • Answer: <strong>{q.correct_answer}</strong>
                      </p>
                    )}
                    <p className="font-body text-caption text-ink">Feedback: {q.explanation}</p>
                    {q.rejection_reason && (
                      <p className="font-body text-caption text-ink">
                        Rejection reason: {q.rejection_reason}
                      </p>
                    )}
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2 pt-2 border-t-2 border-ink/10">
                  {q.status !== "approved" && (
                    <Button
                      type="button"
                      variant="primary"
                      disabled={isWorking}
                      onClick={() =>
                        handlePatchQuestion(q.id, { status: "approved" }, "Question approved.")
                      }
                      icon={<CheckIcon size={18} />}
                    >
                      Approve
                    </Button>
                  )}

                  <input
                    type="text"
                    aria-label={`Rejection reason for ${q.prompt}`}
                    value={rejectDraft}
                    onChange={(e) =>
                      setRejectDrafts((prev) => ({ ...prev, [q.id]: e.target.value }))
                    }
                    placeholder="Rejection reason"
                    className="flex-1 min-w-[180px] px-3 py-2 bg-cream border-2 border-ink rounded-sm font-body text-caption text-ink min-h-[48px] focus-ring"
                  />

                  <Button
                    type="button"
                    variant="secondary"
                    disabled={isWorking}
                    onClick={() =>
                      handlePatchQuestion(
                        q.id,
                        {
                          status: "rejected",
                          rejectionReason: rejectDraft || "Needs clearer phrasing",
                        },
                        "Question rejected."
                      )
                    }
                    icon={<CloseIcon size={18} />}
                  >
                    Reject
                  </Button>
                </div>
              </Card>
            );
          })
        )}
      </section>
    </div>
  );
}
