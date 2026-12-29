import type {GradeLevel,SubjectCode,TopicGroup} from "@/modules/curriculum";

export interface NavigationChild {
  firstName:string;
  avatar:string;
  gradeLevel:GradeLevel;
  dailyTimeLimitMinutes:number;
}
export interface NavigationSubject {
  subjectCode:SubjectCode;
  workingLevel:GradeLevel;
  topics:TopicGroup[];
}
export interface ChildNavigationResponse {
  child:NavigationChild;
  subjects:NavigationSubject[];
  completedLessonIds:string[];
  starsCount:number;
  pointsCount:number;
  badgesCount:number;
  streakDays:number;
  dailyLimitReached:boolean;
}
