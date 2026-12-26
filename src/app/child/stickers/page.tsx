"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button, Card, SpeakerButton, StarCounter } from "@/components/design";
import ConsentRenewalRequiredScreen from "@/components/ConsentRenewalRequiredScreen";
import { ArrowLeftIcon, CheckIcon, LockIcon, StarIcon } from "@/components/icons";
import { createClient } from "@/lib/supabase/client";
import { canAccessChildProfile, type ChildProfile } from "@/modules/identity";
import {
  BADGE_CATALOG,
  formatStreakDisplay,
  fetchChildRewards,
  type RewardSummary,
} from "@/modules/rewards";
import type { GradeLevel } from "@/types/database.types";

export default function ChildStickerBookPage() {
  const router = useRouter();
  const [activeChild, setActiveChild] = useState<ChildProfile | null>(null);
  const [rewards, setRewards] = useState<RewardSummary | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [consentRequiredVersion, setConsentRequiredVersion] = useState<string | null>(null);

  useEffect(() => {
    async function loadStickers() {
      setIsLoading(true);
      const supabase = createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!user) {
        router.replace("/auth/login");
        return;
      }

      const activeRes = await fetch("/api/child/active-child", { cache: "no-store" });
      if (!activeRes.ok) {
        const errPayload = (await activeRes.json().catch(() => ({}))) as {
          code?: string;
          requiredVersion?: string;
        };
        if (activeRes.status === 403 && errPayload.code === "CONSENT_REQUIRED") {
          setConsentRequiredVersion(errPayload.requiredVersion ?? "current");
          setIsLoading(false);
          return;
        }
        router.replace("/family");
        return;
      }

      const { child: childRow } = (await activeRes.json()) as {
        child?: {
          id: string;
          parent_id: string;
          first_name: string;
          avatar: string;
          grade_level: string;
          daily_time_limit_minutes: number;
          created_at: string;
          updated_at: string;
        };
      };

      if (!childRow || !canAccessChildProfile({ parentId: childRow.parent_id }, user.id)) {
        router.replace("/family");
        return;
      }

      const summary = await fetchChildRewards({
        supabase,
        childId: childRow.id as string,
      });

      const schoolGrade = childRow.grade_level as GradeLevel;
      setActiveChild({
        id: childRow.id as string,
        parentId: childRow.parent_id as string,
        firstName: childRow.first_name as string,
        avatar: childRow.avatar as string,
        gradeLevel: schoolGrade,
        englishLevel: schoolGrade,
        mathLevel: schoolGrade,
        dailyTimeLimitMinutes: childRow.daily_time_limit_minutes as number,
        createdAt: childRow.created_at as string,
        updatedAt: childRow.updated_at as string,
      });
      setRewards(summary);
      setIsLoading(false);
    }

    void loadStickers();
  }, [router]);

  if (consentRequiredVersion) {
    return <ConsentRenewalRequiredScreen requiredVersion={consentRequiredVersion} />;
  }

  if (isLoading || !activeChild || !rewards) {
    return (
      <div className="flex flex-1 items-center justify-center p-6 bg-cream font-heading text-h2 text-ink">
        Opening Sticker Book...
      </div>
    );
  }

  const density = activeChild.gradeLevel === "grade_1" ? "early" : "standard";
  const earnedBadgeMap = new Map(rewards.badges.map((b) => [b.code, b]));

  return (
    <div
      data-density={density}
      className="flex flex-col flex-1 p-5 w-full justify-between min-h-screen bg-cream space-y-6"
    >
      <div className="space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <Link href="/child/home">
            <Button type="button" variant="secondary" icon={<ArrowLeftIcon size={20} />}>
              Subjects Home
            </Button>
          </Link>

          <StarCounter count={rewards.stars} />
        </header>

        <Card variant="sun-tint" className="space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1">
              <h1 className="font-heading text-h1 text-ink leading-tight">
                {activeChild.firstName}&apos;s Sticker Book
              </h1>
              <p className="font-body text-body text-ink max-w-[60ch]">
                Collect stars and stickers every time you explore a lesson!
              </p>
            </div>
            <SpeakerButton
              label="Read sticker book summary aloud"
              textToRead={`${activeChild.firstName}, you have ${rewards.stars} stars and ${rewards.points} points!`}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="p-4 bg-cream border-3 border-ink rounded-md space-y-1">
              <span className="font-heading text-caption uppercase text-ink-soft block">
                Total Stars
              </span>
              <span className="font-heading text-h2 text-ink">{rewards.stars}</span>
            </div>

            <div className="p-4 bg-cream border-3 border-ink rounded-md space-y-1">
              <span className="font-heading text-caption uppercase text-ink-soft block">
                Points Earned
              </span>
              <span className="font-heading text-h2 text-ink">{rewards.points}</span>
            </div>

            <div className="p-4 bg-cream border-3 border-ink rounded-md space-y-1">
              <span className="font-heading text-caption uppercase text-ink-soft block">
                Daily Rhythm
              </span>
              <span className="font-heading text-h2 text-ink">
                {formatStreakDisplay(rewards.currentStreakDays)}
              </span>
            </div>
          </div>
        </Card>

        <section aria-label="Stickers and badges" className="space-y-4">
          <h2 className="font-heading text-h2 text-ink">
            My Stickers ({rewards.badges.length} / {BADGE_CATALOG.length})
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {BADGE_CATALOG.map((badge) => {
              const earned = earnedBadgeMap.get(badge.code);
              return (
                <Card
                  key={badge.code}
                  variant={earned ? "sun-tint" : "cream"}
                  className="space-y-3"
                >
                  <div className="flex items-center justify-between gap-3">
                    <div
                      className={`w-14 h-14 rounded-md border-3 border-ink flex items-center justify-center shrink-0 ${earned ? "bg-sun" : "bg-paper"
                        }`}
                    >
                      {earned ? (
                        <StarIcon size={28} className="text-ink fill-sun" />
                      ) : (
                        <LockIcon size={24} className="text-ink-soft" />
                      )}
                    </div>

                    {earned && (
                      <span className="inline-flex items-center gap-1 px-3 py-1 bg-leaf border-2 border-ink rounded-full font-heading text-caption text-ink">
                        <CheckIcon size={16} />
                        Earned
                      </span>
                    )}
                  </div>

                  <div className="space-y-1">
                    <h3 className="font-heading text-h2 text-ink">{badge.title}</h3>
                    <p className="font-body text-body text-ink max-w-[60ch]">
                      {badge.description}
                    </p>
                  </div>
                </Card>
              );
            })}
          </div>
        </section>
      </div>

      <footer className="pt-4 pb-2 text-center">
        <p className="font-body text-caption text-ink-soft">Kidzilla Treehouse Sticker Book</p>
      </footer>
    </div>
  );
}
