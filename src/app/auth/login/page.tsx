"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button, Card, FeedbackBanner } from "@/components/design";
import { ArrowRightIcon, LockIcon } from "@/components/icons";
import { createClient } from "@/lib/supabase/client";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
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
            "Please verify your email address before logging in. Check your inbox (or local Mailpit at http://127.0.0.1:54324)."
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
      setErrorMsg("Could not reach local authentication service. Please check Supabase is running.");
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
          "Verification email sent. Check your inbox (or Mailpit at http://127.0.0.1:54324)."
        );
      }
    } catch {
      setErrorMsg("Unable to resend verification email right now.");
    } finally {
      setIsResending(false);
    }
  };

  return (
    <div className="flex flex-col flex-1 p-6 justify-between bg-cream min-h-screen">
      <div className="space-y-6">
        <header className="pt-4 space-y-2">
          <div className="w-14 h-14 bg-sun rounded-md border-3 border-ink shadow-sm flex items-center justify-center">
            <LockIcon size={28} className="text-ink" />
          </div>
          <h1 className="font-heading text-h1 text-ink">Parent Log In</h1>
          <p className="font-body text-body text-ink-soft max-w-[44ch]">
            Sign in to manage child profiles, working levels, and daily time limits.
          </p>
        </header>

        <Card variant="paper" isParentMode>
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
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="parent@example.com"
                required
                className="w-full px-4 py-3 bg-cream border-2 border-ink rounded-sm font-body text-body text-ink min-h-[48px] focus-ring"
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
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Your password"
                required
                className="w-full px-4 py-3 bg-cream border-2 border-ink rounded-sm font-body text-body text-ink min-h-[48px] focus-ring"
              />
            </div>

            {errorMsg && <FeedbackBanner variant="try_again" message={errorMsg} />}
            {noticeMsg && <FeedbackBanner variant="correct" message={noticeMsg} />}

            {needsVerification && (
              <Button
                type="button"
                variant="secondary"
                disabled={isResending}
                onClick={handleResendVerification}
                className="w-full"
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
              className="w-full"
            >
              {isLoading ? "Signing In..." : "Log In to Family Hub"}
            </Button>
          </form>
        </Card>
      </div>

      <footer className="pt-6 pb-2 text-center space-y-2">
        <p className="font-body text-caption text-ink-soft">
          Don&apos;t have an account yet?{" "}
          <Link href="/auth/signup" className="font-heading text-ink underline">
            Sign Up
          </Link>
        </p>
      </footer>
    </div>
  );
}
