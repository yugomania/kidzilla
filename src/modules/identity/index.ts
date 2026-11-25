// Module: identity
// Public interface for identity, family management, parental consent, and child mode security

export {
  CURRENT_CONSENT_VERSION,
  type ConsentRecord,
  type ConsentCheckResult,
} from "./consent";

export {
  type WorkingLevels,
  type CreateChildInput,
  type UpdateChildInput,
  type ChildProfile,
  ConsentRequiredError,
  InvalidChildProfileError,
  defaultWorkingLevels,
  canAccessChildProfile,
  validateChildInput,
  assertConsentGranted,
} from "./children";

export {
  type ParentGateChallenge,
  generateParentGateChallenge,
  verifyParentGateResponse,
} from "./parent-gate";

export interface Parent {
  id: string;
  email: string;
  role: "parent" | "admin";
  createdAt: string;
}

export const IDENTITY_MODULE = "identity";
