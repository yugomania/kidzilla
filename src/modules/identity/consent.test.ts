import { describe, expect, it } from "vitest";
import { CURRENT_CONSENT_VERSION, evaluateParentalConsent } from "@/modules/identity";

describe("current-version consent enforcement (matches live public.consents schema: id, parent_id, consent_version, agreed_at)", () => {
  it("returns valid when an active consent matches CURRENT_CONSENT_VERSION", () => {
    const result = evaluateParentalConsent([
      {
        consent_version: CURRENT_CONSENT_VERSION,
        agreed_at: "2026-12-20T10:00:00Z",
      },
    ]);

    expect(result).toEqual({
      hasCurrentConsent: true,
      status: "valid",
      requiredVersion: CURRENT_CONSENT_VERSION,
      latestRecordedVersion: CURRENT_CONSENT_VERSION,
      agreedAt: "2026-12-20T10:00:00Z",
    });
  });

  it("returns missing when no consent records exist (or consent row was removed)", () => {
    expect(evaluateParentalConsent([])).toEqual({
      hasCurrentConsent: false,
      status: "missing",
      requiredVersion: CURRENT_CONSENT_VERSION,
      latestRecordedVersion: null,
    });
  });

  it("returns outdated when only older consent versions exist", () => {
    const result = evaluateParentalConsent([
      { consent_version: "placeholder-0.0", agreed_at: "2026-11-01T10:00:00Z" },
    ]);

    expect(result).toMatchObject({
      hasCurrentConsent: false,
      status: "outdated",
      requiredVersion: CURRENT_CONSENT_VERSION,
      latestRecordedVersion: "placeholder-0.0",
    });
  });

  it("finds a valid current consent among historical outdated rows", () => {
    const result = evaluateParentalConsent([
      { consent_version: "placeholder-0.0", agreed_at: "2026-11-01T10:00:00Z" },
      { consent_version: CURRENT_CONSENT_VERSION, agreed_at: "2026-12-20T10:00:00Z" },
    ]);

    expect(result.hasCurrentConsent).toBe(true);
    expect(result.status).toBe("valid");
  });
});

describe("persisted consent revocation and renewal", () => {
  it("returns revoked when revoked_at is present on current consent", () => {
    const result = evaluateParentalConsent([
      {
        consent_version: CURRENT_CONSENT_VERSION,
        agreed_at: "2026-12-20T10:00:00Z",
        revoked_at: "2026-12-21T10:00:00Z",
      },
    ]);

    expect(result).toMatchObject({
      hasCurrentConsent: false,
      status: "revoked",
      requiredVersion: CURRENT_CONSENT_VERSION,
    });
  });
  it("does not resurrect a superseded legacy record after withdrawal", () => {
    expect(evaluateParentalConsent([
      {consent_version:CURRENT_CONSENT_VERSION, agreed_at:"2026-12-25T12:00:00Z", revoked_at:"2026-12-26T12:00:00Z"},
      {consent_version:CURRENT_CONSENT_VERSION, agreed_at:"2026-12-24T12:00:00Z",superseded_at:"2026-12-25T12:00:00Z"},
    ])).toMatchObject({hasCurrentConsent:false,status:"revoked"});
  });
  it("accepts an active renewal while retaining revoked history", () => {
    expect(evaluateParentalConsent([
      {consent_version:CURRENT_CONSENT_VERSION, agreed_at:"2026-12-28T12:00:00Z"},
      {consent_version:CURRENT_CONSENT_VERSION, agreed_at:"2026-12-25T12:00:00Z", revoked_at:"2026-12-26T12:00:00Z"},
    ])).toMatchObject({hasCurrentConsent:true,status:"valid"});
  });

});
