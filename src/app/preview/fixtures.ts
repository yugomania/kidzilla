import type { Question } from "@/modules/assessment";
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
