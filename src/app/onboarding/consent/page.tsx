"use client";

import styles from "@/app/onboarding/onboarding.module.css";
import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Button, Card, FeedbackBanner } from "@/components/design";
import { ArrowRightIcon, CheckIcon, LockIcon } from "@/components/icons";
import { CURRENT_CONSENT_VERSION } from "@/modules/identity";
import { createClient } from "@/lib/supabase/client";

export default function ConsentPage() {
  const router = useRouter();
  const [parentId, setParentId] = useState<string | null>(null);
  const [alreadyConsented, setAlreadyConsented] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    async function loadConsentState() {
      setIsLoading(true);
      const supabase = createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!user) {
        router.replace("/auth/login");
        return;
      }

      setParentId(user.id);

      const { data: existingConsent } = await supabase
        .from("consents")
        .select("id")
        .eq("parent_id", user.id)
        .limit(1)
        .maybeSingle();

      if (existingConsent) {
        setAlreadyConsented(true);
      }

      setIsLoading(false);
    }

    loadConsentState();
  }, [router]);

  const handleAcceptConsent = async () => {
    if (!agreed) {
      setErrorMsg("Please tick the agreement box before continuing.");
      return;
    }

    if (!parentId) {
      router.replace("/auth/login");
      return;
    }

    setIsSubmitting(true);
    setErrorMsg(null);

    try {
      const supabase = createClient();
      const { error } = await supabase.from("consents").insert({
        parent_id: parentId,
        consent_version: CURRENT_CONSENT_VERSION,
        agreed_at: new Date().toISOString(),
      });

      if (error) {
        setErrorMsg(error.message);
        return;
      }

      router.push("/family");
      router.refresh();
    } catch {
      setErrorMsg("Unable to record consent right now. Please try again.");
    } finally {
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

        {alreadyConsented ? (
          <Card variant="paper" isParentMode className={styles.card}>
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-leaf border-2 border-ink flex items-center justify-center shrink-0">
                <CheckIcon size={20} className="text-ink" />
              </div>
              <h2 className="font-heading text-h2 text-ink">Consent Already Recorded</h2>
            </div>
            <p className="font-body text-body text-ink-soft">
              Your parental consent is on file. You can now add and manage child profiles in Family
              Hub.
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
                <strong>No child email or ads:</strong> Children never have email accounts, and
                Kidzilla shows no advertisements or third-party trackers.
              </li>
              <li>
                <strong>Parent-controlled:</strong> You can edit child settings at any time and exit
                child mode only through a parent arithmetic gate.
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

            {errorMsg && <FeedbackBanner variant="try_again" message={errorMsg} />}

            <Button
              type="button"
              variant="primary"
              size="main"
              disabled={!agreed || isSubmitting}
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
