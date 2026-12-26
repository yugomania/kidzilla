"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import Image from "next/image";
import Mascot from "@/components/Mascot";
import { Button, FeedbackBanner } from "@/components/design";
import { ArrowLeftIcon, LockIcon, StarIcon } from "@/components/icons";
import {
  MAX_PASSWORD_LENGTH,
  MIN_PASSWORD_LENGTH,
  PASSWORD_POLICY_HINT,
} from "@/modules/identity";
import { resetPassword } from "./actions";
import styles from "../auth.module.css";

export default function ResetPasswordPage() {
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const result = await resetPassword(password, confirmation);
      if (result.error) setError(result.error);
      else {
        setDone(true);
        setPassword("");
        setConfirmation("");
      }
    } catch {
      setError("Unable to complete your request. Please try again.");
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
        <h2>Choose a strong new password.</h2>
        <p>Keep your family account safe and continue supporting your child&apos;s learning.</p>
        <div className={styles.companionNote}>
          <Mascot variant="owl" className={styles.mascotSmall} sizes="34px" />
          <span>Parent-only security</span>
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
          <h1 className="font-heading text-h1 text-deep-purple">Choose a new password</h1>
        </header>

        <div className={styles.formCard}>
          {done ? (
            <div className="space-y-4">
              <FeedbackBanner
                variant="correct"
                title="Password updated"
                message="Your password has been updated. Please log in again with your new password."
              />
              <Link
                href="/auth/login"
                className="flex min-h-[56px] items-center justify-center rounded-md border-2 border-deep-purple bg-purple text-paper font-heading text-button shadow-soft hover:bg-deep-purple focus-ring"
              >
                Log in again
              </Link>
            </div>
          ) : (
            <form onSubmit={submit} className="space-y-4">
              <div>
                <label
                  htmlFor="new-password"
                  className="block font-heading text-caption uppercase tracking-wider text-ink mb-1.5"
                >
                  New password (at least {MIN_PASSWORD_LENGTH} characters)
                </label>
                <input
                  id="new-password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="new-password"
                  minLength={MIN_PASSWORD_LENGTH}
                  maxLength={MAX_PASSWORD_LENGTH}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  aria-describedby="reset-password-hint"
                  className={styles.field}
                />
                <p id="reset-password-hint" className="font-body text-caption text-ink-soft mt-1">
                  {PASSWORD_POLICY_HINT}
                </p>
              </div>
              <div>
                <label
                  htmlFor="confirm-password"
                  className="block font-heading text-caption uppercase tracking-wider text-ink mb-1.5"
                >
                  Confirm new password
                </label>
                <input
                  id="confirm-password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="new-password"
                  minLength={MIN_PASSWORD_LENGTH}
                  maxLength={MAX_PASSWORD_LENGTH}
                  required
                  value={confirmation}
                  onChange={(e) => setConfirmation(e.target.value)}
                  className={styles.field}
                />
                <button
                  type="button"
                  aria-pressed={showPassword}
                  onClick={() => setShowPassword(!showPassword)}
                  className="min-h-[48px] font-heading text-caption text-deep-purple underline focus-ring rounded-sm px-2"
                >
                  {showPassword ? "Hide passwords" : "Show passwords"}
                </button>
              </div>
              {error && <FeedbackBanner variant="try_again" message={error} />}
              <Button type="submit" variant="primary" size="main" disabled={busy} className="w-full">
                {busy ? "Saving..." : "Save new password"}
              </Button>
            </form>
          )}
        </div>

        <footer className="text-center">
          <Link
            href="/auth/forgot-password"
            className="inline-flex items-center min-h-[48px] font-heading text-caption text-deep-purple underline focus-ring rounded-sm"
          >
            Request a new reset link
          </Link>
        </footer>
      </main>
    </div>
  );
}
