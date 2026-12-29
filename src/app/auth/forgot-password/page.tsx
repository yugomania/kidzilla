"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import Image from "next/image";
import Mascot from "@/components/Mascot";
import { Button, FeedbackBanner } from "@/components/design";
import { ArrowLeftIcon, LockIcon, StarIcon } from "@/components/icons";
import { createClient } from "@/lib/supabase/client";
import styles from "../auth.module.css";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const { error: resetError } = await createClient().auth.resetPasswordForEmail(email.trim(), {
        redirectTo: window.location.origin + "/auth/recovery",
      });
      if (
        resetError &&
        (resetError.status === 429 ||
          resetError.status === 0 ||
          (resetError.status ?? 0) >= 500)
      ) {
        setError("Unable to send a request right now. Please try again later.");
      } else {
        setSent(true);
      }
    } catch {
      setError("Unable to connect. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={styles.shell}>
      <aside className={styles.story}>
        <Link href="/" className={`${styles.brand} focus-ring rounded-sm`}>
          <StarIcon size={28} className="fill-gold text-ink" />
          <span>Kidzilla</span>
        </Link>
        <div className={styles.photoFrame}>
          <Image
            src="/assets/children/parent-child.webp"
            alt="Smiling African mother and daughter checking learning progress together"
            width={960}
            height={640}
            priority
            className={styles.photo}
          />
        </div>
        <h2>We will help you get back in safely.</h2>
        <p>Reset your parent password using a secure link sent to your email.</p>
        <div className={styles.companionNote}>
          <Mascot variant="owl" className={styles.mascotSmall} sizes="34px" />
          <span>Parent-only account recovery</span>
        </div>
      </aside>

      <main className={styles.panel}>
        <header className="pt-4 space-y-3">
          <Link
            href="/auth/login"
            className="inline-flex items-center gap-2 min-h-[48px] font-heading text-caption text-deep-purple underline focus-ring rounded-sm"
          >
            <ArrowLeftIcon size={18} />
            Back to parent login
          </Link>
          <div className={styles.icon}>
            <LockIcon size={28} className="text-ink" />
          </div>
          <h1 className="font-heading text-h1 text-deep-purple">Reset your password</h1>
        </header>

        <div className={styles.formCard}>
          {sent ? (
            <FeedbackBanner
              variant="correct"
              title="Check your inbox"
              message="If an account exists for that email, a reset link will arrive shortly. Open it in this browser and check your spam folder if needed."
            />
          ) : (
            <form onSubmit={submit} className="space-y-4">
              <p className="font-body text-body text-ink-soft">
                Enter the email address associated with your parent account.
              </p>
              <div>
                <label
                  htmlFor="recovery-email"
                  className="block font-heading text-caption uppercase tracking-wider text-ink mb-1.5"
                >
                  Parent email
                </label>
                <input
                  id="recovery-email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className={styles.field}
                />
              </div>
              {error && <FeedbackBanner variant="try_again" message={error} />}
              <Button type="submit" variant="primary" size="main" disabled={busy} className="w-full">
                {busy ? "Sending..." : "Send reset link"}
              </Button>
            </form>
          )}
        </div>
      </main>
    </div>
  );
}
