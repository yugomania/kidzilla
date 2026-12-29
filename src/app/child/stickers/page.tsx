"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import ConsentRenewalRequiredScreen from "@/components/ConsentRenewalRequiredScreen";
import StickerBookView, { type StickerBookChild } from "@/components/StickerBookView";
import type { RewardSummary } from "@/modules/rewards";

export default function ChildStickerBookPage() {
  const router = useRouter();
  const controller = useRef<AbortController | null>(null);
  const [child, setChild] = useState<StickerBookChild | null>(null);
  const [rewards, setRewards] = useState<RewardSummary | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [consentRequiredVersion, setConsentRequiredVersion] = useState<string | null>(null);

  const loadStickers = useCallback(async () => {
    controller.current?.abort();
    const request = new AbortController();
    controller.current = request;
    setIsLoading(true);
    setErrorMessage(null);
    setChild(null);
    setRewards(null);
    setConsentRequiredVersion(null);

    try {
      const response = await fetch("/api/child/rewards", {
        cache: "no-store",
        signal: request.signal,
      });
      if (request.signal.aborted) return;
      if (!response.ok) {
        const error = (await response.json().catch(() => ({}))) as {
          code?: string; requiredVersion?: string;
        };
        if (request.signal.aborted) return;
        if (response.status === 401) {
          router.replace("/auth/login");
          return;
        }
        if (response.status === 403 && error.code === "CONSENT_REQUIRED") {
          setConsentRequiredVersion(error.requiredVersion ?? "current");
          return;
        }
        if (response.status === 403 &&
          (error.code === "NO_ACTIVE_CHILD" || error.code === "CHILD_OWNERSHIP_DENIED")) {
          router.replace("/family");
          return;
        }
        throw new Error("Rewards unavailable");
      }
      const result = (await response.json()) as {
        child?: StickerBookChild; rewards?: RewardSummary;
      };
      if (request.signal.aborted) return;
      if (!result.child || !result.rewards || result.child.id !== result.rewards.childId) {
        throw new Error("Invalid rewards response");
      }
      setChild(result.child);
      setRewards(result.rewards);
    } catch {
      if (!request.signal.aborted) {
        setErrorMessage("Please check your connection and try opening your Sticker Book again.");
      }
    } finally {
      if (!request.signal.aborted) setIsLoading(false);
    }
  }, [router]);

  useEffect(() => {
    void loadStickers();
    return () => controller.current?.abort();
  }, [loadStickers]);

  if (consentRequiredVersion) {
    return <ConsentRenewalRequiredScreen requiredVersion={consentRequiredVersion} />;
  }

  return (
    <StickerBookView
      child={child}
      rewards={rewards}
      isLoading={isLoading}
      errorMessage={errorMessage}
      onRetry={() => void loadStickers()}
      routes={{ home: "/child/home", subjects: "/child/home#subjects", achievements: "/child/stickers" }}
      onParentExitSuccess={() => router.push("/family")}
    />
  );
}
