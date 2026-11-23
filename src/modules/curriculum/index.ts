// Module: curriculum
// Public interface for curriculum levels, subjects, topics, and lessons

export type GradeLevel = "grade_1" | "grade_2" | "grade_3";
export type SubjectCode = "english" | "mathematics";

export interface CurriculumLevel {
  id: string;
  name: string;
  code: GradeLevel;
  ageRange: string;
}

export interface Subject {
  id: string;
  levelId: string;
  name: string;
  code: SubjectCode;
  icon: string;
}

export interface LessonSummary {
  id: string;
  topicId: string;
  title: string;
  orderIndex: number;
  objectivesCount: number;
}

export const CURRICULUM_MODULE = "curriculum";
