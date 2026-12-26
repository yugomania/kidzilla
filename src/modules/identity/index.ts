// Module: identity
// Public interface for identity, family management, parental consent, and child mode security

export {
  CURRENT_CONSENT_VERSION,
  evaluateParentalConsent,
  checkParentCurrentConsent,
  type ConsentDenialReason,
  type ConsentRowInput,
  type ConsentEvaluation,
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
  verifyParentGateQuestionAnswer,
} from "./parent-gate";

export {
  MIN_PASSWORD_LENGTH,
  MAX_PASSWORD_LENGTH,
  PASSWORD_POLICY_HINT,
  type PasswordValidationErrors,
  validateNewPassword,
  validatePasswordWithConfirmation,
} from "./password-policy";

export const SUPPORTED_IANA_TIMEZONES: ReadonlyArray<{ zone: string; label: string }> = [
  { zone: "Africa/Lagos", label: "West Africa Time — Lagos (Africa/Lagos)" },
  { zone: "Africa/Accra", label: "Ghana Mean Time — Accra (Africa/Accra)" },
  { zone: "Africa/Nairobi", label: "East Africa Time — Nairobi (Africa/Nairobi)" },
  { zone: "Africa/Johannesburg", label: "South Africa Time — Johannesburg (Africa/Johannesburg)" },
  { zone: "Europe/London", label: "United Kingdom — London (Europe/London)" },
  { zone: "America/New_York", label: "US Eastern — New York (America/New_York)" },
  { zone: "America/Chicago", label: "US Central — Chicago (America/Chicago)" },
  { zone: "America/Los_Angeles", label: "US Pacific — Los Angeles (America/Los_Angeles)" },
  { zone: "UTC", label: "Coordinated Universal Time (UTC)" },
];

export function isValidIanaTimeZone(timeZone: string): boolean {
  const trimmed = timeZone.trim();
  if (!trimmed) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: trimmed });
    return true;
  } catch {
    return false;
  }
}

export interface Parent {
  id: string;
  email: string;
  role: "parent" | "admin";
  timezone?: string;
  createdAt: string;
}

export const IDENTITY_MODULE = "identity";
