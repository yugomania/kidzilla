// Module: identity
// Public interface for identity, family management, parental consent, and child mode security

export {
  CURRENT_CONSENT_VERSION,
  type ConsentRecord,
  type ConsentCheckResult,
} from "./consent";

export {
  type CreateChildInput,
  type UpdateChildInput,
  type ChildProfile,
  ConsentRequiredError,
  InvalidChildProfileError,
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

export const AVATAR_OPTIONS = [
  { id: "avatar_lion", label: "Leo the Lion", emoji: "🦁", bg: "bg-amber-100" },
  { id: "avatar_owl", label: "Ollie the Owl", emoji: "🦉", bg: "bg-purple-100" },
  { id: "avatar_bear", label: "Barnaby the Bear", emoji: "🐻", bg: "bg-blue-100" },
  { id: "avatar_rabbit", label: "Ruby the Rabbit", emoji: "🐰", bg: "bg-pink-100" },
  { id: "avatar_fox", label: "Felix the Fox", emoji: "🦊", bg: "bg-orange-100" },
  { id: "avatar_turtle", label: "Toby the Turtle", emoji: "🐢", bg: "bg-emerald-100" },
] as const;

export const IDENTITY_MODULE = "identity";
