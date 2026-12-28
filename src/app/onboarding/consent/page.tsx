"use client";

import styles from "@/app/onboarding/onboarding.module.css";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button, Card, FeedbackBanner } from "@/components/design";
import { ArrowRightIcon, CheckIcon, LockIcon } from "@/components/icons";
import { CURRENT_CONSENT_VERSION, MAX_PASSWORD_LENGTH } from "@/modules/identity";
import { createClient } from "@/lib/supabase/client";

export default function ConsentPage() {
  const router = useRouter();
  const [enrollmentAllowed,setEnrollmentAllowed]=useState(false);
  const [alreadyConsented, setAlreadyConsented] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const [password, setPassword] = useState("");
  const [withdrawing, setWithdrawing] = useState(false);
  const [withdrawConfirmed, setWithdrawConfirmed] = useState(false);
  const [withdrawn, setWithdrawn] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const submitting = useRef(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadConsentState = useCallback(async () => {
    setIsLoading(true);
    setLoadFailed(false);
    setErrorMsg(null);
    try {
      const response = await fetch("/api/family/consent", { cache: "no-store" });
      if (response.status === 401) {
        router.replace("/auth/login");
        return;
      }
      const data = await response.json().catch(() => null);
      if (!response.ok || typeof data?.recorded !== "boolean" || typeof data.enrollmentAllowed!=="boolean" || data.version !== CURRENT_CONSENT_VERSION) {
        throw new Error("Consent status unavailable");
      }
      setAlreadyConsented(data.recorded);setEnrollmentAllowed(data.enrollmentAllowed);
    } catch {
      setLoadFailed(true);
      setErrorMsg("Consent status is temporarily unavailable. Please try again.");
    } finally {
      setIsLoading(false);
    }
  }, [router]);

  useEffect(() => { void loadConsentState(); }, [loadConsentState]);

  const handleAcceptConsent = async () => {
    if (submitting.current || loadFailed || !enrollmentAllowed) return;
    if (!agreed || !password.length) {
      setErrorMsg("Confirm your agreement and enter your parent account password.");
      return;
    }

    submitting.current = true;
    setIsSubmitting(true);
    setErrorMsg(null);
    try {
      const response = await fetch("/api/family/consent", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ agreed, password }),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok || result?.recorded !== true || result.version !== CURRENT_CONSENT_VERSION) {
        setErrorMsg(result?.error || "Unable to record consent right now. Please try again.");
        return;
      }
      router.push("/family");
      router.refresh();
    } catch {
      setErrorMsg("Unable to record consent right now. Please try again.");
    } finally {
      setPassword("");
      submitting.current = false;
      setIsSubmitting(false);
    }
  };

  const handleWithdrawConsent = async () => {
    if (submitting.current || !withdrawConfirmed || !password.length) return;
    submitting.current = true;
    setIsSubmitting(true);
    setErrorMsg(null);
    try {
      const response = await fetch("/api/family/consent", {
        method: "DELETE", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ withdraw: true, password }),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok || result?.recorded !== false || result?.withdrawn !== true) {
        setErrorMsg(result?.error || "Unable to confirm consent withdrawal. Please try again.");
        return;
      }
      setAlreadyConsented(false);
      setWithdrawing(false);
      setWithdrawConfirmed(false);
      setWithdrawn(true);
    } catch {
      setErrorMsg("Unable to confirm consent withdrawal. Please try again.");
    } finally {
      setPassword("");
      submitting.current = false;
      setIsSubmitting(false);
    }
  };

  const handleSignOut = async () => {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.replace("/auth/login");
  };

  if (isLoading) {
    return (
      <div className="flex flex-1 items-center justify-center p-6 bg-cream font-heading text-h2 text-ink">
        Loading consent form...
      </div>
    );
  }

  return (
    <div className={styles.shell} data-public-site>
      <div className={styles.content}>
        <p className={styles.step}>Step 2 of 3 · Parental consent</p>
        <header className={styles.header}>
          <div className="space-y-2">
            <div className="w-14 h-14 bg-teal-tint rounded-md border-3 border-ink shadow-sm flex items-center justify-center">
              <LockIcon size={28} className="text-ink" />
            </div>
            <h1 className="font-heading text-h1 text-ink">Parental Consent</h1>
            <p className="font-body text-body text-ink-soft max-w-[46ch]">
              Required before creating any child profile.
            </p>
          </div>

          <Button type="button" variant="secondary" onClick={handleSignOut}>
            Log Out
          </Button>
        </header>

        {/* Placeholder Notice Banner */}
        <div className={styles.notice}>
          <strong>Placeholder Consent Copy ({CURRENT_CONSENT_VERSION}):</strong> This is temporary
          placeholder wording for development and will be replaced after legal review before the
          pilot.
        </div>

        {loadFailed ? (
          <Card variant="paper" isParentMode className="space-y-4">
            <FeedbackBanner variant="try_again" title="Consent status unavailable"
              message={errorMsg ?? "Please try again to check your consent."} />
            <Button type="button" variant="secondary" onClick={() => void loadConsentState()}>Try Again</Button>
          </Card>
        ) : withdrawn ? (
          <Card variant="paper" isParentMode className="space-y-4">
            <FeedbackBanner variant="correct" title="Consent withdrawn" message="Learning is now paused. Existing records are retained so you can review or delete them from the Parent Dashboard." />
            <Button type="button" variant="primary" onClick={() => router.push("/dashboard")}>Return to Parent Dashboard</Button>
            <Button type="button" variant="secondary" onClick={() => { setWithdrawn(false); setAgreed(false); }}>Review and renew consent</Button>
          </Card>
        ) : alreadyConsented ? (
          <Card variant="paper" isParentMode className={styles.card}>
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-leaf border-2 border-ink flex items-center justify-center shrink-0">
                <CheckIcon size={20} className="text-ink" />
              </div>
              <h2 className="font-heading text-h2 text-ink">Consent Already Recorded</h2>
            </div>
            <p className="font-body text-body text-ink-soft">
              {enrollmentAllowed?"Your parental consent is on file. You can now add and manage child profiles in Family Hub.":"Your consent record is on file, but learner enrollment is paused pending review. You can still manage existing records or withdraw consent."}
            </p>
            <Button
              type="button"
              variant="primary"
              size="main"
              onClick={() => router.push("/family")}
              icon={<ArrowRightIcon size={20} />}
              className={styles.action}
            >
              Continue to Family Hub
            </Button>
            {withdrawing ? (
              <div className="space-y-3 border-t-2 border-ink pt-4">
                <h3 className="font-heading text-h2 text-ink">Withdraw parental consent?</h3>
                <p className="font-body text-body text-ink-soft">
                  This pauses learning for all your child profiles, including existing sessions.
                  It does not delete your saved records; you can still review or delete them.
                </p>
                <label className="flex items-start gap-3 min-h-[48px] p-3 border-2 border-ink rounded-sm">
                  <input type="checkbox" checked={withdrawConfirmed} disabled={isSubmitting} onChange={e=>setWithdrawConfirmed(e.target.checked)} className="w-6 h-6 shrink-0 accent-ink" />
                  <span>I confirm I want to withdraw consent and pause learning.</span>
                </label>
                <label htmlFor="withdraw-parent-password" className="block font-body text-body font-bold text-ink">Parent account password</label>
                <input id="withdraw-parent-password" type="password" autoComplete="off" maxLength={MAX_PASSWORD_LENGTH} disabled={isSubmitting} value={password} onChange={e=>{setPassword(e.target.value); setErrorMsg(null);}} className="w-full font-body text-body py-3 px-4 bg-paper border-2 border-ink rounded-sm min-h-[56px] focus-ring" />
                {errorMsg && <FeedbackBanner variant="try_again" message={errorMsg} />}
                <Button type="button" variant="secondary" disabled={isSubmitting} onClick={()=>{setWithdrawing(false); setWithdrawConfirmed(false); setPassword("");setErrorMsg(null);}}>Cancel withdrawal</Button>
                <Button type="button" variant="primary" disabled={isSubmitting || !withdrawConfirmed || !password.length} onClick={handleWithdrawConsent}>
                  {isSubmitting ? "Withdrawing…" : "Confirm Consent Withdrawal"}
                </Button>
              </div>
            ) : (
              <Button type="button" variant="secondary" disabled={isSubmitting} onClick={()=>{setWithdrawing(true);setPassword("");setErrorMsg(null);}}>Withdraw Consent</Button>
            )}
          </Card>
        ) : !enrollmentAllowed ? (
          <Card variant="paper" isParentMode className="space-y-4">
            <FeedbackBanner variant="try_again" title="Child enrollment is not open" message="The consent and child privacy review must be completed before enrolling learners."/>
            <Button type="button" variant="secondary" onClick={()=>router.push("/family")}>Return to Family Hub</Button>
          </Card>
        ) : (
          <Card variant="paper" isParentMode className="space-y-4">
            <h2 className="font-heading text-h2 text-ink">
              Child Privacy Summary ({CURRENT_CONSENT_VERSION})
            </h2>

            <ul className="list-disc pl-5 space-y-2 font-body text-body text-ink">
              <li>
                <strong>Profiles only:</strong> Child profiles store only a first name, chosen
                avatar, school grade, subject working levels, and a daily time limit.
              </li>
              <li>
                <strong>No child email:</strong> Children do not have their own email accounts in Kidzilla. External video and AI privacy and safety requirements still need review before launch.
              </li>
              <li>
                <strong>Parent-controlled:</strong> You can edit child settings at any time and exit
                child mode using your parent account password.
              </li>
            </ul>

            <p className="font-body text-caption text-ink-soft">
              Recording consent stores the consent version ({CURRENT_CONSENT_VERSION}) and timestamp
              under your parent account.
            </p>

            <label
              htmlFor="consent-checkbox"
              className="flex items-start gap-3 p-4 bg-sun-tint border-2 border-ink rounded-sm cursor-pointer"
            >
              <input
                id="consent-checkbox"
                type="checkbox"
                checked={agreed}
                onChange={(e) => {
                  setAgreed(e.target.checked);
                  setErrorMsg(null);
                }}
                className="w-6 h-6 mt-0.5 accent-ink cursor-pointer shrink-0"
              />
              <span className="font-body text-body text-ink leading-snug">
                I confirm that I am the parent or legal guardian and consent to creating child
                profiles under this placeholder policy ({CURRENT_CONSENT_VERSION}).
              </span>
            </label>

            <label htmlFor="consent-parent-password" className="block font-body text-body font-bold text-ink">
              Parent account password
            </label>
            <input
              id="consent-parent-password"
              type="password"
              autoComplete="off"
              maxLength={MAX_PASSWORD_LENGTH}
              disabled={isSubmitting}
              value={password}
              onChange={e => { setPassword(e.target.value); setErrorMsg(null); }}
              placeholder="Enter your password"
              className="w-full font-body text-body text-ink py-3 px-4 bg-paper border-2 border-ink rounded-sm min-h-[56px] focus-ring"
            />
            {errorMsg && <FeedbackBanner variant="try_again" message={errorMsg} />}

            <Button
              type="button"
              variant="primary"
              size="main"
              disabled={!agreed || !password.length || isSubmitting}
              onClick={handleAcceptConsent}
              icon={<CheckIcon size={20} />}
              className="w-full"
            >
              {isSubmitting ? "Saving Consent..." : "Accept & Continue to Family Hub"}
            </Button>
          </Card>
        )}
      </div>

      <footer className="pt-6 pb-2 text-center">
        <p className="font-body text-caption text-ink-soft">
          Kidzilla • Verifiable Parental Consent ({CURRENT_CONSENT_VERSION})
        </p>
      </footer>
    </div>
  );
}
