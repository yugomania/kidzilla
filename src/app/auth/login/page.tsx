"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { Button, FeedbackBanner } from "@/components/design";
import { ArrowRightIcon, LockIcon, StarIcon } from "@/components/icons";
import styles from "../auth.module.css";
import Mascot from "@/components/Mascot";
import { createClient } from "@/lib/supabase/client";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isResending, setIsResending] = useState(false);
  const [needsVerification, setNeedsVerification] = useState(false);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const err = params.get("error");
    if (err === "verification_failed" || err === "missing_token") {
      setErrorMsg("Email verification link is invalid or expired. Please request a new link.");
    }
  }, []);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    setNeedsVerification(false);

    try {
      const supabase = createClient();
      const trimmedEmail = email.trim();
      const { data, error } = await supabase.auth.signInWithPassword({
        email: trimmedEmail,
        password,
      });

      if (error) {
        if (error.message.toLowerCase().includes("email not confirmed")) {
          setNeedsVerification(true);
          setErrorMsg(
            "Please verify your email address before logging in. Check your inbox."
          );
          return;
        }
        setErrorMsg(error.message);
        return;
      }

      if (data.user) {
        // Ensure parent record exists before routing
        await supabase.from("parents").upsert(
          {
            id: data.user.id,
            email: data.user.email ?? trimmedEmail,
            role: "parent",
          },
          { onConflict: "id", ignoreDuplicates: true }
        );

        const { data: consent } = await supabase
          .from("consents")
          .select("id")
          .eq("parent_id", data.user.id)
          .limit(1)
          .maybeSingle();

        router.push(consent ? "/family" : "/onboarding/consent");
        router.refresh();
      }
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
        options: { emailRedirectTo: `${window.location.origin}/auth/callback` },
      });
      if (error) {
        setErrorMsg(error.message);
      } else {
        setNoticeMsg(
          "Verification email sent. Check your inbox."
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
            src="/assets/children/hero-learning.webp"
            alt="Two smiling young African children learning together at a sunlit table"
            width={1200}
            height={675}
            priority
            className={styles.photo}
          />
        </div>
        <h2>Welcome back to the learning adventure.</h2>
        <p>Explore English and Mathematics, one joyful step at a time.</p>
        <div className={styles.companionNote}>
          <Mascot variant="dinosaur" className={styles.mascotSmall} sizes="34px" />
          <span>Dino is waiting inside the treehouse</span>
        </div>
      </aside>
      <main className={styles.panel}>
        <header className="pt-4 space-y-3">
          <Link href="/" className="inline-flex items-center min-h-[48px] font-heading text-caption underline focus-ring rounded-sm">Back to Kidzilla home</Link>
          <div className={styles.icon}>
            <LockIcon size={28} className="text-ink" />
          </div>
          <h1 className="font-heading text-h1 text-ink">Parent Log In</h1>
          <p className="font-body text-body text-ink-soft max-w-[44ch]">
            Sign in to manage child profiles, working levels, and daily time limits.
          </p>
        </header>

        <div className={styles.formCard}>
          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label
                htmlFor="login-email"
                className="block font-heading text-caption uppercase tracking-wider text-ink mb-1.5"
              >
                Parent Email
              </label>
              <input
                id="login-email"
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
                htmlFor="login-password"
                className="block font-heading text-caption uppercase tracking-wider text-ink mb-1.5"
              >
                Password
              </label>
              <input
                id="login-password"
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Your password"
                required
                className={styles.field}
              />
                <button type="button" aria-pressed={showPassword} onClick={() => setShowPassword(!showPassword)} className="min-h-[48px] font-heading text-caption underline focus-ring rounded-sm px-2">{showPassword ? "Hide password" : "Show password"}</button>
            </div>

            <Link href="/auth/forgot-password" className="inline-flex min-h-[48px] items-center underline focus-ring">Forgot password?</Link>
            {errorMsg && <FeedbackBanner variant="try_again" message={errorMsg} />}
            {noticeMsg && <FeedbackBanner variant="correct" message={noticeMsg} />}

            {needsVerification && (
              <Button
                type="button"
                variant="secondary"
                disabled={isResending}
                onClick={handleResendVerification}
                className={styles.action}
              >
                {isResending ? "Sending..." : "Resend Verification Email"}
              </Button>
            )}

            <Button
              type="submit"
              variant="primary"
              size="main"
              disabled={isLoading}
              icon={<ArrowRightIcon size={20} />}
              className={styles.action}
            >
              {isLoading ? "Signing In..." : "Log In to Family Hub"}
            </Button>
          </form>
        </div>

      <footer className="pt-6 pb-2 text-center space-y-2">
        <p className="font-body text-caption text-ink-soft">
          Don&apos;t have an account yet?{" "}
          <Link href="/auth/signup" className="inline-flex items-center min-h-[48px] font-heading text-ink underline focus-ring rounded-sm">
            Sign Up
          </Link>
        </p>
      </footer>
      </main>
    </div>
  );
}
