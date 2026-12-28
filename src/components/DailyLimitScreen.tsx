"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button, Card, SpeakerButton, StarCounter } from "@/components/design";
import { ArrowLeftIcon, LockIcon, StarIcon } from "@/components/icons";
import ParentGateModal from "@/components/ParentGateModal";

interface DailyLimitScreenProps {
  childName: string;
  dailyLimitMinutes: number;
  starsCount?: number;
  isPreview?: boolean;
}

export default function DailyLimitScreen({
  childName,
  dailyLimitMinutes,
  starsCount = 0,
  isPreview = false,
}: DailyLimitScreenProps) {
  const router = useRouter();
  const [isGateOpen, setIsGateOpen] = useState(false);

  const handleParentExit = () => {
    setIsGateOpen(false);
    router.push(isPreview ? "/preview/family" : "/family");
  };

  return (
    <div className="flex flex-col flex-1 p-5 w-full justify-between min-h-screen bg-cream">
      <div className="space-y-6">
        <header className="flex items-center justify-between gap-3">
          <Link href={isPreview ? "/preview/child-home" : "/child/home"}>
            <Button type="button" variant="secondary" icon={<ArrowLeftIcon size={20} />}>
              Home
            </Button>
          </Link>

          <StarCounter count={starsCount} />
        </header>

        <Card variant="sun-tint" className="space-y-5">
          <div className="flex items-start justify-between gap-3">
            <div className="w-16 h-16 rounded-md bg-sun border-3 border-ink shadow-sm flex items-center justify-center shrink-0">
              <StarIcon size={34} className="text-ink fill-sun" />
            </div>

            <SpeakerButton
              label="Read daily rest message aloud"
              textToRead={`Great work today, ${childName}! You have finished your ${dailyLimitMinutes} minutes of learning for today. See you tomorrow!`}
            />
          </div>

          <div className="space-y-2">
            <h1 className="font-heading text-h1 text-ink leading-tight">
              Great work today, see you tomorrow!
            </h1>
            <p className="font-body text-lesson text-ink max-w-[60ch]">
              You reached your {dailyLimitMinutes}-minute learning time for today, {childName}. Take
              a rest, play outside, and come back tomorrow for a new lesson!
            </p>
          </div>

          <div className="flex flex-col sm:flex-row gap-3">
            <Link href={isPreview ? "/preview/rewards" : "/child/stickers"} className="flex-1">
              <Button
                type="button"
                variant="primary"
                size="main"
                icon={<StarIcon size={20} />}
                className="w-full"
              >
                Open Sticker Book
              </Button>
            </Link>

            <Button
              type="button"
              variant="secondary"
              size="main"
              onClick={() => setIsGateOpen(true)}
              icon={<LockIcon size={20} />}
              className="flex-1"
            >
              Parents
            </Button>
          </div>
        </Card>
      </div>

      <ParentGateModal
        isOpen={isGateOpen}
        previewOnly={isPreview}
        onSuccess={handleParentExit}
        onCancel={() => setIsGateOpen(false)}
        title="Parent Settings"
      />
    </div>
  );
}
