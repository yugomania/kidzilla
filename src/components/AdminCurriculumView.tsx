"use client";

import { useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { BookOpen, CheckCircle2, ClipboardList, Film, RefreshCw, Search, AlertCircle, ChevronDown } from "lucide-react";
import { Button, Card, EmptyState, StatusBadge } from "@/components/design";
import {
  READINESS_ISSUE_LABELS,
  type CurriculumReadiness,
  type LessonReadiness,
} from "@/modules/curriculum";
import styles from "@/app/admin/curriculum/curriculum.module.css";

export interface AdminCurriculumViewProps {
  data: CurriculumReadiness | null;
  loading?: boolean;
  error?: string | null;
  onReload: () => void;
  previewControls?: ReactNode;
  contentHref: (lesson: LessonReadiness) => string;
  questionsHref: (lesson: LessonReadiness) => string;
}

export default function AdminCurriculumView({ data, loading, error, onReload, previewControls, contentHref, questionsHref }: AdminCurriculumViewProps) {
  const [query, setQuery] = useState("");
  const [grade, setGrade] = useState("all");
  const [subject, setSubject] = useState("all");
  const [status, setStatus] = useState("all");
  const filtered = useMemo(() => {
    const search = query.trim().toLowerCase();
    return (data?.lessons ?? []).filter(lesson =>
      (grade === "all" || (lesson.level ?? "unassigned") === grade) &&
      (subject === "all" || (lesson.subject ?? "unassigned") === subject) &&
      (status === "all" || (status === "ready" ? lesson.checklistComplete : status === "sample" ? lesson.isSample : !lesson.checklistComplete)) &&
      (!search || [lesson.title, lesson.topic, lesson.strand, lesson.levelName, lesson.subjectName].some(text => text.toLowerCase().includes(search)))
    );
  }, [data, query, grade, subject, status]);
  const resetFilters = () => { setQuery(""); setGrade("all"); setSubject("all"); setStatus("all"); };

  return (
    <main className={styles.shell}>
      {previewControls}
      <header className={styles.header}>
        <div>
          <p className={styles.eyebrow}><BookOpen size={20} aria-hidden="true" /> Curriculum Management</p>
          <h1>Pilot Curriculum Readiness</h1>
          <p>Review lessons across grades and subjects, spot content gaps, and open the existing video and question review queues.</p>
        </div>
        <Button type="button" variant="secondary" onClick={onReload} disabled={loading} icon={<RefreshCw size={20} aria-hidden="true" />}>
          {loading ? "Checking..." : "Refresh Checklist"}
        </Button>
      </header>

      <div className={styles.notice}>
        <AlertCircle size={24} aria-hidden="true" />
        <div>
          <strong>Content checklist, not publishing approval</strong>
          <p>Checks saved review metadata only: explanation, objectives, approved primary and backup video, and at least five approved practice and assignment questions per lesson. Human content review and live playback checks are still required before launch.</p>
        </div>
      </div>

      {loading ? (
        <Card isParentMode className="space-y-3" role="status" aria-live="polite">
          <h2 className="font-heading text-h2 text-deep-purple">Loading curriculum...</h2>
          <p className="font-body text-body text-ink-soft">Reading the current approved content records.</p>
        </Card>
      ) : error || !data ? (
        <EmptyState
          icon={<AlertCircle size={30} aria-hidden="true" />}
          title="Curriculum checklist unavailable"
          description={error ?? "No report has been loaded yet."}
          actionLabel="Try Again"
          onAction={onReload}
        />
      ) : (
        <>
          <section className={styles.stats} aria-label="Curriculum metrics">
            {[
              { title: "Lessons", value: data.totals.lessons, Icon: BookOpen },
              { title: "Checklist complete", value: data.totals.checklistComplete, Icon: CheckCircle2 },
              { title: "Needs review", value: data.totals.needsReview, Icon: AlertCircle },
              { title: "Draft questions", value: data.totals.draftQuestions, Icon: ClipboardList },
              { title: "Video review queue", value: data.totals.pendingVideoCandidates, Icon: Film },
            ].map(({ title, value, Icon }) => (
              <div className={styles.stat} key={title}>
                <span><Icon size={24} aria-hidden="true" /></span>
                <div><p>{title}</p><strong>{value}</strong></div>
              </div>
            ))}
          </section>

          <section className={styles.report} aria-labelledby="lesson-checklist">
            <div className={styles.reportHead}>
              <div>
                <h2 id="lesson-checklist">Lesson checklist</h2>
                <p>{data.totals.sampleLessons} sample lesson(s) · checked {new Date(data.checkedAt).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" })} UTC</p>
              </div>
              <p role="status" aria-live="polite">{filtered.length} of {data.lessons.length} lessons shown</p>
            </div>

            <div className={styles.filters} role="group" aria-label="Filter curriculum">
              <label className={styles.search}><span>Search lessons</span><div><Search size={20} aria-hidden="true" /><input type="search" aria-label="Search lessons" value={query} onChange={e => setQuery(e.target.value)} placeholder="Title, topic or subject" /></div></label>
              <label><span>Grade</span><select aria-label="Grade" value={grade} onChange={e => setGrade(e.target.value)}>
                <option value="all">All grades</option><option value="grade_1">Grade 1</option><option value="grade_2">Grade 2</option><option value="grade_3">Grade 3</option>
                {data.lessons.some(l => l.level === null) && <option value="unassigned">Unassigned</option>}
              </select></label>
              <label><span>Subject</span><select aria-label="Subject" value={subject} onChange={e => setSubject(e.target.value)}>
                <option value="all">All subjects</option><option value="mathematics">Mathematics</option><option value="english">English</option>
                {data.lessons.some(l => l.subject === null) && <option value="unassigned">Unassigned</option>}
              </select></label>
              <label><span>Checklist</span><select aria-label="Checklist" value={status} onChange={e => setStatus(e.target.value)}>
                <option value="all">All statuses</option><option value="review">Needs review</option><option value="ready">Checklist complete</option><option value="sample">Sample lessons</option>
              </select></label>
              <Button variant="quiet" type="button" onClick={resetFilters}>Clear Filters</Button>
            </div>

            {filtered.length === 0 ? (
              <EmptyState icon={<BookOpen size={30} aria-hidden="true" />}
                title={data.lessons.length === 0 ? "No curriculum lessons yet" : "No lessons match these filters"}
                description={data.lessons.length === 0 ? "Add and review curriculum content through the approved authoring workflow." : "Clear the filters to see all lessons."}
                actionLabel={data.lessons.length ? "Clear Filters" : undefined}
                onAction={resetFilters}
              />
            ) : (
              <ul className={styles.lessonList}>
                {filtered.map(lesson => (
                  <li key={lesson.id} className={styles.lessonCard} data-checklist-complete={lesson.checklistComplete}>
                    <div className={styles.lessonTop}>
                      <div>
                        <p className={styles.breadcrumb}>{lesson.levelName} · {lesson.subjectName} · {lesson.topic}</p>
                        <h3>{lesson.title}</h3>
                      </div>
                      <StatusBadge tone={lesson.checklistComplete ? "success" : "warning"}>
                        {lesson.checklistComplete ? "Checklist complete" : "Needs review"}
                      </StatusBadge>
                    </div>
                    <dl className={styles.checks}>
                      <div><dt>Objectives</dt><dd>{lesson.objectives.length}</dd></div>
                      <div><dt>Primary video</dt><dd>{lesson.primaryReviewed ? "Reviewed" : "Missing"}</dd></div>
                      <div><dt>Backup video</dt><dd>{lesson.backupReviewed ? "Reviewed" : "Missing"}</dd></div>
                      <div><dt>Practice</dt><dd>{lesson.approvedPractice} / 5+</dd></div>
                      <div><dt>Assignment</dt><dd>{lesson.approvedAssignment} / 5+</dd></div>
                    </dl>
                    {lesson.issues.length > 0 ? (
                      <ul className={styles.issues} aria-label="Content checklist gaps">
                        {lesson.issues.map(issue => <li key={issue}>{READINESS_ISSUE_LABELS[issue]}</li>)}
                      </ul>
                    ) : (
                      <p className={styles.good}><CheckCircle2 size={20} aria-hidden="true" /> Stored checklist criteria met. Verify the actual content and playback before launch.</p>
                    )}
                    <details className={styles.details}>
                      <summary><span>Read lesson details</span><ChevronDown size={20} aria-hidden="true" /></summary>
                      <div>
                        <p><strong>Strand:</strong> {lesson.strand}</p>
                        <p><strong>Short explanation:</strong> {lesson.shortExplanation || "Not provided"}</p>
                        <p><strong>Objectives:</strong></p>
                        {lesson.objectives.length ? <ul>{lesson.objectives.map((objective, index) => <li key={index}>{objective}</li>)}</ul> : <p>No objectives recorded.</p>}
                      </div>
                    </details>
                    <div className={styles.actions}>
                      <Link href={contentHref(lesson)} className={styles.actionLink}><Film size={20} aria-hidden="true" /> Review videos ({lesson.pendingVideoCandidates})</Link>
                      <Link href={questionsHref(lesson)} className={styles.actionLink}><ClipboardList size={20} aria-hidden="true" /> Review questions ({lesson.draftQuestions} draft)</Link>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </main>
  );
}
