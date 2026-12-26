import type { DashboardChildData } from "@/modules/analytics";
import type { Question } from "@/modules/assessment";
import type { TopicGroup } from "@/modules/curriculum";
import type { ChildProfile } from "@/modules/identity";
import type { GradeLevel, SubjectCode } from "@/types/database.types";

export const PREVIEW_PARENT = {
  id: "preview-parent-001",
  email: "parent.preview@example.com",
  timezone: "Africa/Lagos",
  consentVersion: "placeholder-0.1",
  consentedAt: "2026-12-01T09:15:00Z",
};

export const PREVIEW_CHILDREN: ChildProfile[] = [
  {
    id: "preview-child-zainab",
    parentId: PREVIEW_PARENT.id,
    firstName: "Zainab",
    avatar: "avatar_lion",
    gradeLevel: "grade_1",
    englishLevel: "grade_2",
    mathLevel: "grade_1",
    dailyTimeLimitMinutes: 20,
    createdAt: "2026-12-01T09:20:00Z",
    updatedAt: "2026-12-18T14:00:00Z",
  },
  {
    id: "preview-child-tobi",
    parentId: PREVIEW_PARENT.id,
    firstName: "Tobi",
    avatar: "avatar_owl",
    gradeLevel: "grade_3",
    englishLevel: "grade_3",
    mathLevel: "grade_2",
    dailyTimeLimitMinutes: 30,
    createdAt: "2026-12-02T11:00:00Z",
    updatedAt: "2026-12-19T16:30:00Z",
  },
];

export interface PreviewLessonSummary {
  id: string;
  subjectCode: SubjectCode;
  topicTitle: string;
  title: string;
  shortExplanation: string;
  durationLabel: string;
  completed: boolean;
  objectives: string[];
  gradeLevel: GradeLevel;
}

export const PREVIEW_LESSONS: PreviewLessonSummary[] = [
  {
    id: "preview-math-1",
    subjectCode: "mathematics",
    topicTitle: "Numbers 1 to 10",
    title: "Counting Objects from 1 to 10",
    shortExplanation:
      "We count objects one by one: 1, 2, 3, 4, 5, 6, 7, 8, 9, 10! The last number we say tells us how many there are in total.",
    durationLabel: "4m 15s",
    completed: true,
    objectives: ["Count up to 10 objects accurately using one-to-one correspondence"],
    gradeLevel: "grade_1",
  },
  {
    id: "preview-math-2",
    subjectCode: "mathematics",
    topicTitle: "Combining Sets",
    title: "Adding Small Sets of Objects",
    shortExplanation:
      "When we put two groups together, we add them. If you have 2 apples and get 1 more apple, you have 3 apples in all.",
    durationLabel: "5m 02s",
    completed: false,
    objectives: ["Combine two small groups and find the total up to 10"],
    gradeLevel: "grade_1",
  },
  {
    id: "preview-math-3",
    subjectCode: "mathematics",
    topicTitle: "Combining Sets",
    title: "Number Bonds to 5",
    shortExplanation:
      "Two smaller numbers can snap together to make 5: 0 and 5, 1 and 4, or 2 and 3.",
    durationLabel: "3m 48s",
    completed: false,
    objectives: ["Recall pairs of numbers that sum to 5"],
    gradeLevel: "grade_1",
  },
  {
    id: "preview-eng-1",
    subjectCode: "english",
    topicTitle: "Short Vowel Sounds",
    title: "Exploring Short A Words",
    shortExplanation:
      "The short 'a' says /a/ as in apple, cat, hat, and mat. Listen carefully for the middle sound!",
    durationLabel: "4m 40s",
    completed: true,
    objectives: ["Identify the short /a/ sound in simple CVC words"],
    gradeLevel: "grade_1",
  },
  {
    id: "preview-eng-2",
    subjectCode: "english",
    topicTitle: "High-Frequency Words",
    title: "Reading Everyday Sight Words",
    shortExplanation:
      "Sight words like 'the', 'and', 'is', and 'to' appear in almost every story we read. Knowing them helps us read smoothly.",
    durationLabel: "4m 10s",
    completed: false,
    objectives: ["Recognise and read 5 high-frequency sight words"],
    gradeLevel: "grade_1",
  },
];

export const PREVIEW_COMPLETED_LESSON_IDS: Record<string, ReadonlySet<string>> = {
  "preview-child-zainab": new Set(["preview-math-1", "preview-eng-1"]),
  "preview-child-tobi": new Set(["preview-math-1", "preview-math-2", "preview-eng-1"]),
};

export function buildPreviewTopicGroups(subjectCode: SubjectCode): TopicGroup[] {
  const lessons = PREVIEW_LESSONS.filter((item) => item.subjectCode === subjectCode);
  const groupMap = new Map<string, TopicGroup>();

  lessons.forEach((item, index) => {
    const minutes = Math.max(1, Number.parseInt(item.durationLabel, 10) || 4);
    const existing = groupMap.get(item.topicTitle);
    const lessonSummary = {
      id: item.id,
      topicId: `preview-topic-${item.subjectCode}-${item.topicTitle.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
      title: item.title,
      shortExplanation: item.shortExplanation,
      orderIndex: index + 1,
      durationMinutes: minutes,
      isSample: false,
    };

    if (existing) {
      existing.lessons.push(lessonSummary);
    } else {
      groupMap.set(item.topicTitle, {
        id: lessonSummary.topicId,
        title: item.topicTitle,
        description:
          subjectCode === "mathematics"
            ? "Explore numbers step by step with visual examples and practice."
            : "Build reading confidence with short stories, sounds, and everyday words.",
        strandTitle:
          subjectCode === "mathematics" ? "Number Sense" : "Reading & Phonics",
        lessons: [lessonSummary],
      });
    }
  });

  return Array.from(groupMap.values());
}

export const PREVIEW_QUESTIONS: Question[] = [
  {
    id: "preview-q-mc",
    lessonId: "preview-math-2",
    objectiveId: "preview-obj-1",
    isAssignment: false,
    type: "multiple_choice",
    prompt: "You have 2 mangoes and a friend gives you 3 more. How many mangoes do you have?",
    options: ["4 mangoes", "5 mangoes", "6 mangoes"],
    correctAnswer: "5 mangoes",
    explanation: "Start at 2 and count on 3 more: 3, 4, 5! You have 5 mangoes.",
    orderIndex: 1,
    status: "approved",
  },
  {
    id: "preview-q-tf",
    lessonId: "preview-math-2",
    objectiveId: "preview-obj-1",
    isAssignment: false,
    type: "true_false",
    prompt: "Is 3 + 1 equal to 4?",
    options: ["True", "False"],
    correctAnswer: "True",
    explanation: "Yes! One more after 3 is 4.",
    orderIndex: 2,
    status: "approved",
  },
  {
    id: "preview-q-num",
    lessonId: "preview-math-2",
    objectiveId: "preview-obj-1",
    isAssignment: true,
    type: "number_entry",
    prompt: "Count the total: 4 + 2 = ?",
    options: [],
    correctAnswer: "6",
    explanation: "Counting on from 4 gives 5, 6!",
    orderIndex: 3,
    status: "approved",
  },
  {
    id: "preview-q-match",
    lessonId: "preview-eng-1",
    objectiveId: "preview-obj-2",
    isAssignment: true,
    type: "tap_to_match",
    prompt: "Match each sum to its answer.",
    options: [
      { left: "1 + 1", right: "2" },
      { left: "2 + 2", right: "4" },
      { left: "3 + 2", right: "5" },
    ],
    correctAnswer: JSON.stringify([
      { left: "1 + 1", right: "2" },
      { left: "2 + 2", right: "4" },
      { left: "3 + 2", right: "5" },
    ]),
    explanation: "Great matching! 1+1=2, 2+2=4, and 3+2=5.",
    orderIndex: 4,
    status: "approved",
  },
];

export const PREVIEW_OWL_REPLIES: Record<"explain_simply" | "example", string> = {
  explain_simply:
    "Adding means putting two groups together and counting them all! Start with the first number, then count up for each item in the second group.",
  example:
    "Imagine 2 red pencils on your desk. Put 1 blue pencil next to them. Count them together: 1, 2, 3 pencils!",
};

export const PREVIEW_PARENT_DASHBOARD_CHILDREN: DashboardChildData[] = [
  {
    childId: "preview-child-zainab",
    firstName: "Zainab",
    avatar: "avatar_lion",
    schoolGrade: "grade_1",
    dailyTimeLimitMinutes: 20,
    englishLevel: "grade_2",
    mathLevel: "grade_1",
    lessonsCompletedTotal: 5,
    activeMinutesToday: 14,
    activeMinutesThisWeek: 78,
    starsTotal: 13,
    pointsTotal: 185,
    badges: [
      {
        id: "badge-preview-1",
        child_id: "preview-child-zainab",
        badge_code: "first_lesson",
        title: "First Explorer",
        description: "Completed your very first lesson!",
        earned_at: "2026-12-18T10:00:00Z",
      },
      {
        id: "badge-preview-2",
        child_id: "preview-child-zainab",
        badge_code: "three_day_streak",
        title: "Three-Day Trailblazer",
        description: "Learned on 3 days in a row!",
        earned_at: "2026-12-21T15:30:00Z",
      },
    ],
    subjectScores: [
      {
        subjectCode: "mathematics",
        subjectLabel: "Mathematics",
        workingLevel: "grade_1",
        objectivesTracked: 2,
        recentAttemptsTotal: 10,
        recentCorrectTotal: 8,
        accuracyPercent: 80,
        hasEnoughData: true,
      },
      {
        subjectCode: "english",
        subjectLabel: "English",
        workingLevel: "grade_2",
        objectivesTracked: 2,
        recentAttemptsTotal: 9,
        recentCorrectTotal: 8,
        accuracyPercent: 89,
        hasEnoughData: true,
      },
    ],
    objectives: [
      {
        objectiveId: "prev-obj-1",
        description: "Count objects from 1 to 10 accurately",
        lessonId: "preview-math-1",
        lessonTitle: "Counting Objects 1 to 10",
        subjectCode: "mathematics",
        masteryStatus: "secure",
        attemptsCount: 5,
        recentAttemptsCount: 5,
        recentCorrectCount: 5,
        evidenceText: "5 of the last 5 answers correct",
        lastAttemptedAt: "2026-12-22T14:15:00Z",
      },
      {
        objectiveId: "prev-obj-2",
        description: "Combine two small sets to make up to 10",
        lessonId: "preview-math-2",
        lessonTitle: "Adding Small Sets",
        subjectCode: "mathematics",
        masteryStatus: "needs_revision",
        attemptsCount: 5,
        recentAttemptsCount: 5,
        recentCorrectCount: 2,
        evidenceText: "2 of the last 5 answers correct",
        lastAttemptedAt: "2026-12-23T09:10:00Z",
      },
      {
        objectiveId: "prev-obj-3",
        description: "Identify short /a/ sounds in simple words",
        lessonId: "preview-eng-1",
        lessonTitle: "Exploring Short A Words",
        subjectCode: "english",
        masteryStatus: "secure",
        attemptsCount: 5,
        recentAttemptsCount: 5,
        recentCorrectCount: 4,
        evidenceText: "4 of the last 5 answers correct",
        lastAttemptedAt: "2026-12-21T15:20:00Z",
      },
      {
        objectiveId: "prev-obj-4",
        description: "Read high-frequency sight words smoothly",
        lessonId: "preview-eng-2",
        lessonTitle: "Reading Everyday Sight Words",
        subjectCode: "english",
        masteryStatus: "learning",
        attemptsCount: 4,
        recentAttemptsCount: 4,
        recentCorrectCount: 3,
        evidenceText: "3 of the last 4 answers correct",
        lastAttemptedAt: "2026-12-22T16:00:00Z",
      },
    ],
    strengths: [
      {
        objectiveId: "prev-obj-1",
        description: "Count objects from 1 to 10 accurately",
        lessonId: "preview-math-1",
        lessonTitle: "Counting Objects 1 to 10",
        subjectCode: "mathematics",
        masteryStatus: "secure",
        attemptsCount: 5,
        recentAttemptsCount: 5,
        recentCorrectCount: 5,
        evidenceText: "5 of the last 5 answers correct",
        lastAttemptedAt: "2026-12-22T14:15:00Z",
      },
      {
        objectiveId: "prev-obj-3",
        description: "Identify short /a/ sounds in simple words",
        lessonId: "preview-eng-1",
        lessonTitle: "Exploring Short A Words",
        subjectCode: "english",
        masteryStatus: "secure",
        attemptsCount: 5,
        recentAttemptsCount: 5,
        recentCorrectCount: 4,
        evidenceText: "4 of the last 5 answers correct",
        lastAttemptedAt: "2026-12-21T15:20:00Z",
      },
    ],
    areasToPractise: [
      {
        objectiveId: "prev-obj-2",
        description: "Combine two small sets to make up to 10",
        lessonId: "preview-math-2",
        lessonTitle: "Adding Small Sets",
        subjectCode: "mathematics",
        masteryStatus: "needs_revision",
        attemptsCount: 5,
        recentAttemptsCount: 5,
        recentCorrectCount: 2,
        evidenceText: "2 of the last 5 answers correct",
        lastAttemptedAt: "2026-12-23T09:10:00Z",
      },
    ],
    stillLearning: [
      {
        objectiveId: "prev-obj-4",
        description: "Read high-frequency sight words smoothly",
        lessonId: "preview-eng-2",
        lessonTitle: "Reading Everyday Sight Words",
        subjectCode: "english",
        masteryStatus: "learning",
        attemptsCount: 4,
        recentAttemptsCount: 4,
        recentCorrectCount: 3,
        evidenceText: "3 of the last 4 answers correct",
        lastAttemptedAt: "2026-12-22T16:00:00Z",
      },
    ],
    revisionSuggestions: [
      {
        targetObjectiveId: "prev-obj-2",
        targetObjectiveDescription: "Combine two small sets to make up to 10",
        suggestedObjectiveId: "prev-obj-1",
        suggestedObjectiveDescription: "Count objects from 1 to 10 accurately",
        suggestedLessonId: "preview-math-1",
        suggestedLessonTitle: "Counting Objects 1 to 10",
        subjectCode: "mathematics",
        explanation: "Practise Counting Objects 1 to 10 before Adding Small Sets",
        evidence: "2 of the last 5 answers correct",
      },
    ],
    recentActivity: [
      {
        id: "day-7",
        child_id: "preview-child-zainab",
        local_date: "2026-12-26",
        lessons_completed: 1,
        active_minutes: 14,
        questions_answered: 6,
        correct_count: 5,
        last_updated_at: "2026-12-26T09:30:00Z",
      },
      {
        id: "day-6",
        child_id: "preview-child-zainab",
        local_date: "2026-12-25",
        lessons_completed: 0,
        active_minutes: 0,
        questions_answered: 0,
        correct_count: 0,
        last_updated_at: "2026-12-25T18:00:00Z",
      },
      {
        id: "day-5",
        child_id: "preview-child-zainab",
        local_date: "2026-12-24",
        lessons_completed: 1,
        active_minutes: 18,
        questions_answered: 8,
        correct_count: 7,
        last_updated_at: "2026-12-24T16:20:00Z",
      },
      {
        id: "day-4",
        child_id: "preview-child-zainab",
        local_date: "2026-12-23",
        lessons_completed: 1,
        active_minutes: 12,
        questions_answered: 5,
        correct_count: 3,
        last_updated_at: "2026-12-23T15:10:00Z",
      },
      {
        id: "day-3",
        child_id: "preview-child-zainab",
        local_date: "2026-12-22",
        lessons_completed: 1,
        active_minutes: 16,
        questions_answered: 6,
        correct_count: 5,
        last_updated_at: "2026-12-22T14:40:00Z",
      },
      {
        id: "day-2",
        child_id: "preview-child-zainab",
        local_date: "2026-12-21",
        lessons_completed: 1,
        active_minutes: 10,
        questions_answered: 4,
        correct_count: 4,
        last_updated_at: "2026-12-21T15:30:00Z",
      },
      {
        id: "day-1",
        child_id: "preview-child-zainab",
        local_date: "2026-12-20",
        lessons_completed: 0,
        active_minutes: 8,
        questions_answered: 3,
        correct_count: 2,
        last_updated_at: "2026-12-20T11:00:00Z",
      },
    ],
    pendingProposals: [
      {
        id: "prop-zainab-1",
        child_id: "preview-child-zainab",
        subject_code: "english",
        current_level: "grade_2",
        proposed_level: "grade_3",
        direction: "up",
        reason: "Over 80% of Grade 2 English objectives are marked secure across recent sessions.",
        status: "pending",
        resolved_at: null,
        created_at: "2026-12-25T12:00:00Z",
        updated_at: "2026-12-25T12:00:00Z",
      },
    ],
    lastUpdatedAt: "2026-12-26T09:30:00Z",
  },
  {
    childId: "preview-child-tobi",
    firstName: "Tobi",
    avatar: "avatar_owl",
    schoolGrade: "grade_3",
    dailyTimeLimitMinutes: 30,
    englishLevel: "grade_3",
    mathLevel: "grade_2",
    lessonsCompletedTotal: 9,
    activeMinutesToday: 22,
    activeMinutesThisWeek: 108,
    starsTotal: 24,
    pointsTotal: 340,
    badges: [
      {
        id: "badge-tobi-1",
        child_id: "preview-child-tobi",
        badge_code: "first_lesson",
        title: "First Explorer",
        description: "Completed your very first lesson!",
        earned_at: "2026-12-10T10:00:00Z",
      },
      {
        id: "badge-tobi-2",
        child_id: "preview-child-tobi",
        badge_code: "five_lessons_completed",
        title: "High-Five Learner",
        description: "Completed 5 lessons!",
        earned_at: "2026-12-19T14:00:00Z",
      },
      {
        id: "badge-tobi-3",
        child_id: "preview-child-tobi",
        badge_code: "first_perfect_assignment",
        title: "Star Scholar",
        description: "Got every assignment question right on a lesson!",
        earned_at: "2026-12-22T17:10:00Z",
      },
    ],
    subjectScores: [
      {
        subjectCode: "mathematics",
        subjectLabel: "Mathematics",
        workingLevel: "grade_2",
        objectivesTracked: 2,
        recentAttemptsTotal: 10,
        recentCorrectTotal: 9,
        accuracyPercent: 90,
        hasEnoughData: true,
      },
      {
        subjectCode: "english",
        subjectLabel: "English",
        workingLevel: "grade_3",
        objectivesTracked: 1,
        recentAttemptsTotal: 5,
        recentCorrectTotal: 5,
        accuracyPercent: 100,
        hasEnoughData: true,
      },
    ],
    objectives: [
      {
        objectiveId: "tobi-obj-1",
        description: "Understand tens and ones place value",
        lessonId: "preview-math-3",
        lessonTitle: "Number Bonds to 5",
        subjectCode: "mathematics",
        masteryStatus: "secure",
        attemptsCount: 5,
        recentAttemptsCount: 5,
        recentCorrectCount: 5,
        evidenceText: "5 of the last 5 answers correct",
        lastAttemptedAt: "2026-12-24T10:00:00Z",
      },
      {
        objectiveId: "tobi-obj-2",
        description: "Use capital letters and periods accurately",
        lessonId: "preview-eng-2",
        lessonTitle: "Reading Everyday Sight Words",
        subjectCode: "english",
        masteryStatus: "secure",
        attemptsCount: 5,
        recentAttemptsCount: 5,
        recentCorrectCount: 5,
        evidenceText: "5 of the last 5 answers correct",
        lastAttemptedAt: "2026-12-25T16:00:00Z",
      },
    ],
    strengths: [
      {
        objectiveId: "tobi-obj-1",
        description: "Understand tens and ones place value",
        lessonId: "preview-math-3",
        lessonTitle: "Number Bonds to 5",
        subjectCode: "mathematics",
        masteryStatus: "secure",
        attemptsCount: 5,
        recentAttemptsCount: 5,
        recentCorrectCount: 5,
        evidenceText: "5 of the last 5 answers correct",
        lastAttemptedAt: "2026-12-24T10:00:00Z",
      },
      {
        objectiveId: "tobi-obj-2",
        description: "Use capital letters and periods accurately",
        lessonId: "preview-eng-2",
        lessonTitle: "Reading Everyday Sight Words",
        subjectCode: "english",
        masteryStatus: "secure",
        attemptsCount: 5,
        recentAttemptsCount: 5,
        recentCorrectCount: 5,
        evidenceText: "5 of the last 5 answers correct",
        lastAttemptedAt: "2026-12-25T16:00:00Z",
      },
    ],
    areasToPractise: [],
    stillLearning: [],
    revisionSuggestions: [],
    recentActivity: [
      {
        id: "tday-7",
        child_id: "preview-child-tobi",
        local_date: "2026-12-26",
        lessons_completed: 1,
        active_minutes: 22,
        questions_answered: 8,
        correct_count: 8,
        last_updated_at: "2026-12-26T09:10:00Z",
      },
      {
        id: "tday-6",
        child_id: "preview-child-tobi",
        local_date: "2026-12-25",
        lessons_completed: 1,
        active_minutes: 18,
        questions_answered: 6,
        correct_count: 5,
        last_updated_at: "2026-12-25T16:00:00Z",
      },
      {
        id: "tday-5",
        child_id: "preview-child-tobi",
        local_date: "2026-12-24",
        lessons_completed: 1,
        active_minutes: 25,
        questions_answered: 9,
        correct_count: 8,
        last_updated_at: "2026-12-24T17:00:00Z",
      },
    ],
    pendingProposals: [],
    lastUpdatedAt: "2026-12-26T09:10:00Z",
  },
];

export const PREVIEW_DASHBOARD_METRICS = {
  "preview-child-zainab": {
    lessonsCompleted: 5,
    activeMinutesToday: 14,
    activeMinutesWeek: 62,
    stars: 13,
    points: 185,
    streakDays: 3,
    recentAccuracy: 86,
    strengths: ["Counting 1 to 10", "Short /a/ vowel sounds"],
    needsPractice: ["Adding small sets up to 10"],
    objectives: [
      { subject: "Mathematics", title: "Count objects 1–10", status: "secure", accuracy: 92 },
      { subject: "Mathematics", title: "Combine sets to 10", status: "learning", accuracy: 74 },
      { subject: "English", title: "Short vowel /a/", status: "secure", accuracy: 90 },
      { subject: "English", title: "High-frequency sight words", status: "needs_revision", accuracy: 55 },
    ],
    proposal: {
      id: "prop-zainab-1",
      subject: "English",
      fromLevel: "Grade 2",
      toLevel: "Grade 3",
      reason: "Over 80% of Grade 2 English objectives are marked secure across recent sessions.",
    },
  },
  "preview-child-tobi": {
    lessonsCompleted: 9,
    activeMinutesToday: 22,
    activeMinutesWeek: 108,
    stars: 24,
    points: 340,
    streakDays: 5,
    recentAccuracy: 91,
    strengths: ["Place value (tens & ones)", "Consonant digraphs"],
    needsPractice: ["2-digit addition with regrouping"],
    objectives: [
      { subject: "Mathematics", title: "Tens and ones", status: "secure", accuracy: 95 },
      { subject: "Mathematics", title: "2-digit addition", status: "learning", accuracy: 78 },
      { subject: "English", title: "Sentence mechanics", status: "secure", accuracy: 93 },
    ],
    proposal: null,
  },
};

export const PREVIEW_ADMIN_QUEUE = {
  quota: { date: "2026-12-23", unitsUsed: 412, limit: 8000, remaining: 7588 },
  videoCandidates: [
    {
      id: "vc-1",
      lessonTitle: "Adding Small Sets of Objects",
      title: "Counting & Simple Addition for Kids",
      channel: "Sample Kids Learning Studio",
      duration: "4m 55s",
      status: "in_review",
      madeForKids: true,
      captions: true,
      score: 0.88,
    },
    {
      id: "vc-2",
      lessonTitle: "Counting Objects from 1 to 10",
      title: "Placeholder Sample Video",
      channel: "Placeholder Channel",
      duration: "3m 10s",
      status: "stale",
      madeForKids: true,
      captions: false,
      score: 0.5,
    },
  ],
  questions: [
    {
      id: "aq-1",
      lessonTitle: "Adding Small Sets of Objects",
      type: "multiple_choice",
      prompt: "What is 2 + 2?",
      status: "draft",
      source: "stub",
    },
    {
      id: "aq-2",
      lessonTitle: "Exploring Short A Words",
      type: "true_false",
      prompt: "The word 'cat' has the short /a/ sound.",
      status: "approved",
      source: "human",
    },
    {
      id: "aq-3",
      lessonTitle: "Number Bonds to 5",
      type: "number_entry",
      prompt: "What number goes with 3 to make 5?",
      status: "draft",
      source: "stub",
    },
  ],
  tutorMonitor: {
    activeProvider: "stub",
    freeTextEnabled: false,
    childUiEnabled: false,
    sessionsToday: 4,
    flaggedCount: 1,
    estimatedCostUsd: "0.00",
    flags: [
      {
        id: "flag-1",
        lessonTitle: "Adding Small Sets of Objects",
        reason: "preview_sample_length_check",
        source: "output_moderation",
        createdAt: "2026-12-23T00:10:00Z",
      },
    ],
  },
};
