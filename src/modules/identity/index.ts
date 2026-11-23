// Module: identity
// Public interface for identity and family management

export interface Parent {
  id: string;
  email: string;
  role: "parent" | "admin";
  createdAt: string;
}

export interface ChildProfile {
  id: string;
  parentId: string;
  firstName: string;
  avatar: string;
  gradeLevel: "grade_1" | "grade_2" | "grade_3";
  dailyTimeLimitMinutes: number;
  createdAt: string;
}

export interface ConsentRecord {
  id: string;
  parentId: string;
  consentVersion: string;
  agreedAt: string;
  ipAddress?: string;
}

export const IDENTITY_MODULE = "identity";
