"use client";

import React, { useRef, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { Button, FeedbackBanner } from "@/components/design";
import { ArrowRightIcon, CheckIcon, LockIcon, StarIcon } from "@/components/icons";
import styles from "../auth.module.css";
import Mascot from "@/components/Mascot";
import { createClient } from "@/lib/supabase/client";
import {
  MAX_PASSWORD_LENGTH,
  MIN_PASSWORD_LENGTH,
  PASSWORD_POLICY_HINT,
  submitParentRegistration,
  type RegistrationFieldErrors,
} from "./validation";

export default function SignUpPage() {
  const router = useRouter();
  const inFlightRef = useRef(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<RegistrationFieldErrors>({});
  const [isLoading, setIsLoading] = useState(false);
  const [isResending, setIsResending] = useState(false);
  const [awaitingVerification, setAwaitingVerification] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handlePasswordChange = (value: string) => {
    setPassword(value);
    setFieldErrors((prev) => {
      const next = { ...prev };
      delete next.password;
      if (confirmPassword) {
        if (value !== confirmPassword) {
          next.confirmPassword =
            "Passwords do not match. Please enter the same password in both fields.";
        } else {
          delete next.confirmPassword;
        }
      }
      return next;
    });
  };

  const handleConfirmPasswordChange = (value: string) => {
    setConfirmPassword(value);
    setFieldErrors((prev) => {
      const next = { ...prev };
      if (!value) {
        delete next.confirmPassword;
      } else if (password !== value) {
        next.confirmPassword =
          "Passwords do not match. Please enter the same password in both fields.";
      } else {
        delete next.confirmPassword;
      }
      return next;
    });
  };

  const handleConfirmPasswordBlur = () => {
    if (confirmPassword && password !== confirmPassword) {
      setFieldErrors((prev) => ({
        ...prev,
        confirmPassword:
          "Passwords do not match. Please enter the same password in both fields.",
      }));
    }
  };

  const handleSignUp = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (inFlightRef.current || isLoading) {
      return;
    }

    setErrorMsg(null);
    setStatusMessage(null);
    inFlightRef.current = true;
    setIsLoading(true);

    try {
      const supabase = createClient();
      const result = await submitParentRegistration({
        values: { email, password, confirmPassword },
        origin: window.location.origin,
        supabase,
        isSubmitting: false,
      });

      if (result.status === "validation_error") {
        setFieldErrors(result.errors);
        return;
      }

      setFieldErrors({});

      if (result.status === "error") {
        setErrorMsg(result.message);
        return;
      }

      if (result.status === "authenticated") {
        router.push(result.redirectTo);
        return;
      }

      if (result.status === "verification_sent") {
        // Local Supabase with enable_confirmations = true sends link to Mailpit
        setAwaitingVerification(true);
        setStatusMessage(result.message);
      }
    } finally {
      inFlightRef.current = false;
      setIsLoading(false);
    }
  };

  const handleResendVerification = async () => {
    if (!email.trim() || isResending) return;
    setIsResending(true);
    setErrorMsg(null);

    try {
      const supabase = createClient();
      const { error } = await supabase.auth.resend({
        type: "signup",
        email: email.trim(),
        options: {
          emailRedirectTo: `${window.location.origin}/auth/callback`,
        },
      });

      if (error) {
        setErrorMsg(error.message);
      } else {
        setStatusMessage("A fresh verification email has been sent. Check your inbox.");
      }
    } catch {
      setErrorMsg("Unable to resend verification email right now.");
    } finally {
      setIsResending(false);
    }
  };

  return (
    <div className={styles.shell} data-public-site>
      <aside className={styles.story}>
        <Link href="/" className={`${styles.brand} focus-ring rounded-sm`}>
          <StarIcon size={28} className="fill-gold text-ink" />
          <span>Kidzilla</span>
        </Link>
        <div className={styles.photoFrame}>
          <Image
            src="/assets/children/english-reading.webp"
            alt="Young African girl and a friend joyfully reading a storybook together"
            width={960}
            height={640}
            priority
            className={styles.photo}
          />
        </div>
        <h2>Every adventure starts with a little curiosity.</h2>
        <p>Create your parent account to guide English and Mathematics lessons every day.</p>
        <div className={styles.companionNote}>
          <Mascot variant="owl" className={styles.mascotSmall} sizes="34px" />
          <span>With safe study help from Owl</span>
        </div>
      </aside>
      <main className={styles.panel}>
        <header className="pt-2 space-y-2.5">
          <Link
            href="/"
            className="inline-flex items-center min-h-[48px] font-heading text-caption text-deep-purple underline focus-ring rounded-sm"
          >
            Back to Kidzilla home
          </Link>
          <div className={styles.icon}>
            <StarIcon size={28} className="text-ink fill-gold" />
          </div>
          <h1 className="font-heading text-h1 text-deep-purple">Create Parent Account</h1>
          <p className="font-body text-body text-ink-soft max-w-[46ch]">
            Accounts belong to parents. Children get simple profiles with no email address.
          </p>
        </header>

        <p className="font-heading text-caption text-deep-purple">
          Step 1 of 3 · Account → Consent → Child profile
        </p>

        <div className={styles.formCard}>
          {awaitingVerification ? (
            <div className="space-y-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-forest-tint border-2 border-forest flex items-center justify-center shrink-0">
                  <CheckIcon size={20} className="text-ink" />
                </div>
                <h2 className="font-heading text-h2 text-deep-purple">Verify Your Email</h2>
              </div>

              <p className="font-body text-body text-ink">{statusMessage}</p>

              <div className="p-3 bg-gold-tint border-2 border-gold rounded-sm font-body text-caption text-ink">
                After clicking the link in your email, you will continue straight to the parental
                consent step.
              </div>

              {errorMsg && <FeedbackBanner variant="try_again" message={errorMsg} />}

              <div className="flex flex-col gap-3 pt-1">
                <Button
                  type="button"
                  variant="secondary"
                  disabled={isResending}
                  onClick={handleResendVerification}
                  className={styles.action}
                >
                  {isResending ? "Sending..." : "Resend Verification Email"}
                </Button>
                <Link
                  href="/auth/login"
                  className="flex min-h-[56px] items-center justify-center bg-gold text-ink border-2 border-ink rounded-md shadow-soft hover:bg-gold-tint font-heading text-button focus-ring"
                >
                  Go to Parent Log In
                </Link>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSignUp} noValidate className="space-y-4">
              <div>
                <label
                  htmlFor="signup-email"
                  className="block font-heading text-caption uppercase tracking-wider text-ink mb-1.5"
                >
                  Parent Email Address
                </label>
                <input
                  id="signup-email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (fieldErrors.email) {
                      setFieldErrors((prev) => ({ ...prev, email: undefined }));
                    }
                  }}
                  placeholder="parent@example.com"
                  required
                  aria-invalid={Boolean(fieldErrors.email)}
                  aria-describedby={fieldErrors.email ? "signup-email-error" : undefined}
                  className={styles.field}
                />
                {fieldErrors.email && (
                  <p id="signup-email-error" role="alert" className={styles.fieldError}>
                    {fieldErrors.email}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="signup-password"
                  className="block font-heading text-caption uppercase tracking-wider text-ink mb-1.5"
                >
                  Password
                </label>
                <input
                  id="signup-password"
                  name="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => handlePasswordChange(e.target.value)}
                  placeholder={`At least ${MIN_PASSWORD_LENGTH} characters (passphrases welcome)`}
                  minLength={MIN_PASSWORD_LENGTH}
                  maxLength={MAX_PASSWORD_LENGTH}
                  required
                  aria-invalid={Boolean(fieldErrors.password)}
                  aria-describedby={
                    fieldErrors.password
                      ? "signup-password-hint signup-password-error"
                      : "signup-password-hint"
                  }
                  className={styles.field}
                />
                <p id="signup-password-hint" className="font-body text-caption text-ink-soft mt-1">
                  {PASSWORD_POLICY_HINT}
                </p>
                <button
                  type="button"
                  aria-pressed={showPassword}
                  aria-controls="signup-password"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className={`${styles.toggleBtn} focus-ring rounded-sm`}
                >
                  {showPassword ? "Hide password" : "Show password"}
                </button>
                {fieldErrors.password && (
                  <p id="signup-password-error" role="alert" className={styles.fieldError}>
                    {fieldErrors.password}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="signup-confirm-password"
                  className="block font-heading text-caption uppercase tracking-wider text-ink mb-1.5"
                >
                  Confirm Password
                </label>
                <input
                  id="signup-confirm-password"
                  name="confirmPassword"
                  type={showConfirmPassword ? "text" : "password"}
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => handleConfirmPasswordChange(e.target.value)}
                  onBlur={handleConfirmPasswordBlur}
                  placeholder="Re-enter your password"
                  minLength={MIN_PASSWORD_LENGTH}
                  maxLength={MAX_PASSWORD_LENGTH}
                  required
                  aria-invalid={Boolean(fieldErrors.confirmPassword)}
                  aria-describedby={
                    fieldErrors.confirmPassword ? "signup-confirm-password-error" : undefined
                  }
                  className={styles.field}
                />
                <button
                  type="button"
                  aria-pressed={showConfirmPassword}
                  aria-controls="signup-confirm-password"
                  onClick={() => setShowConfirmPassword((prev) => !prev)}
                  className={`${styles.toggleBtn} focus-ring rounded-sm`}
                >
                  {showConfirmPassword ? "Hide confirm password" : "Show confirm password"}
                </button>
                {fieldErrors.confirmPassword && (
                  <p
                    id="signup-confirm-password-error"
                    role="alert"
                    className={styles.fieldError}
                  >
                    {fieldErrors.confirmPassword}
                  </p>
                )}
              </div>

              {errorMsg && <FeedbackBanner variant="try_again" message={errorMsg} />}

              <Button
                type="submit"
                variant="primary"
                size="main"
                disabled={isLoading}
                aria-busy={isLoading}
                icon={<ArrowRightIcon size={20} />}
                className={styles.submitAction}
              >
                {isLoading ? "Creating Account..." : "Create Account"}
              </Button>
            </form>
          )}
        </div>

        <footer className="pt-4 pb-4 space-y-3 text-center">
          <div className="inline-flex items-center gap-2 px-4 py-2 bg-gold-tint border-2 border-gold rounded-full font-body text-caption text-ink">
            <LockIcon size={18} className="text-ink shrink-0" />
            <span>Parent-owned accounts • Child data minimised</span>
          </div>

          <p className="font-body text-caption text-ink-soft">
            Already have an account?{" "}
            <Link
              href="/auth/login"
              className="inline-flex items-center min-h-[48px] font-heading text-deep-purple underline focus-ring rounded-sm"
            >
              Log In
            </Link>
          </p>
        </footer>
      </main>
    </div>
  );
}
