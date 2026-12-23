"use client";

import React, { useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { Button, FeedbackBanner } from "@/components/design";
import { ArrowRightIcon, CheckIcon, LockIcon, StarIcon } from "@/components/icons";
import styles from "../auth.module.css";
import Mascot from "@/components/Mascot";
import { createClient } from "@/lib/supabase/client";

export default function SignUpPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isResending, setIsResending] = useState(false);
  const [awaitingVerification, setAwaitingVerification] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setErrorMsg(null);
    setStatusMessage(null);

    try {
      const supabase = createClient();
      const trimmedEmail = email.trim();
      const emailRedirectTo = `${window.location.origin}/auth/callback`;

      const { data, error } = await supabase.auth.signUp({
        email: trimmedEmail,
        password,
        options: {
          emailRedirectTo,
        },
      });

      if (error) {
        setErrorMsg(error.message);
        return;
      }

      if (data.session && data.user) {
        // Confirm parent row exists when session is active immediately
        await supabase.from("parents").upsert(
          {
            id: data.user.id,
            email: data.user.email ?? trimmedEmail,
            role: "parent",
          },
          { onConflict: "id", ignoreDuplicates: true }
        );
        router.push("/onboarding/consent");
        return;
      }

      // Local Supabase with enable_confirmations = true sends link to Mailpit
      setAwaitingVerification(true);
      setStatusMessage(
        "Verification email sent. Open the confirmation link in your inbox to verify and continue."
      );
    } catch {
      setErrorMsg("Unable to connect right now. Check your connection and try again.");
    } finally {
      setIsLoading(false);
    }
  };

  const handleResendVerification = async () => {
    if (!email.trim()) return;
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
        setStatusMessage(
          "A fresh verification email has been sent. Check your inbox."
        );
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
        <header className="pt-4 space-y-3">
          <Link href="/" className="inline-flex items-center min-h-[48px] font-heading text-caption underline focus-ring rounded-sm">Back to Kidzilla home</Link>
          <div className={styles.icon}>
            <StarIcon size={28} className="text-ink fill-sun" />
          </div>
          <h1 className="font-heading text-h1 text-ink">Create Parent Account</h1>
          <p className="font-body text-body text-ink-soft max-w-[46ch]">
            Accounts belong to parents. Children get simple profiles with no email address.
          </p>
        </header>

        <p className="font-heading text-caption text-ink">Step 1 of 3 · Account → Consent → Child profile</p>
        <div className={styles.formCard}>
          {awaitingVerification ? (
            <div className="space-y-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-leaf border-2 border-ink flex items-center justify-center shrink-0">
                  <CheckIcon size={20} className="text-ink" />
                </div>
                <h2 className="font-heading text-h2 text-ink">Verify Your Email</h2>
              </div>

              <p className="font-body text-body text-ink">{statusMessage}</p>

              <div className="p-3 bg-sun-tint border-2 border-ink rounded-sm font-body text-caption text-ink">
                After clicking the link in your email, you will continue straight to the parental consent step.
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
                <Link href="/auth/login" className="flex min-h-[56px] items-center justify-center bg-sun border-3 border-ink rounded-md shadow-md font-heading text-button focus-ring">Go to Parent Log In</Link>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSignUp} className="space-y-4">
              <div>
                <label
                  htmlFor="signup-email"
                  className="block font-heading text-caption uppercase tracking-wider text-ink mb-1.5"
                >
                  Parent Email Address
                </label>
                <input
                  id="signup-email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="parent@example.com"
                  required
                  className={styles.field}
                />
              </div>

              <div>
                <label
                  htmlFor="signup-password"
                  className="block font-heading text-caption uppercase tracking-wider text-ink mb-1.5"
                >
                  Choose Password
                </label>
                <input
                  id="signup-password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="At least 6 characters"
                  minLength={6}
                  required
                  className={styles.field}
                />
                <button type="button" aria-pressed={showPassword} onClick={() => setShowPassword(!showPassword)} className="min-h-[48px] font-heading text-caption underline focus-ring rounded-sm px-2">{showPassword ? "Hide password" : "Show password"}</button>
              </div>

              {errorMsg && <FeedbackBanner variant="try_again" message={errorMsg} />}

              <Button
                type="submit"
                variant="primary"
                size="main"
                disabled={isLoading}
                icon={<ArrowRightIcon size={20} />}
                className={styles.action}
              >
                {isLoading ? "Creating Account..." : "Sign Up & Verify Email"}
              </Button>
            </form>
          )}
        </div>

      <footer className="pt-6 pb-2 space-y-3 text-center">
        <div className="inline-flex items-center gap-2 px-4 py-2 bg-sun-tint border-2 border-ink rounded-full font-body text-caption text-ink">
          <LockIcon size={18} className="text-ink" />
          <span>Parent-owned accounts • Child data minimised</span>
        </div>

        <p className="font-body text-caption text-ink-soft">
          Already have an account?{" "}
          <Link href="/auth/login" className="inline-flex items-center min-h-[48px] font-heading text-ink underline focus-ring rounded-sm">
            Log In
          </Link>
        </p>
      </footer>
      </main>
    </div>
  );
}
