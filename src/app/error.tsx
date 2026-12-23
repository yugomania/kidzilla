"use client";

import React from "react";
import Link from "next/link";
import Mascot from "@/components/Mascot";
import { Button, Card } from "@/components/design";
import { ArrowLeftIcon, RefreshIcon } from "@/components/icons";

export default function GlobalError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main className="min-h-screen w-full flex items-center justify-center p-6 bg-cream text-ink">
      <Card variant="paper" className="w-full max-w-lg flex flex-col items-center text-center gap-5">
        <Mascot variant="owl" className="w-24 h-auto" sizes="96px" />
        <div className="space-y-2">
          <h1 className="font-heading text-h1 text-deep-purple text-center">
            Oops! Something tripped us up
          </h1>
          <p className="font-body text-body text-ink-soft text-center">
            Do not worry — your learning progress is safe. Try again or head back to Kidzilla home.
          </p>
        </div>
        <div className="flex flex-wrap justify-center gap-3 w-full">
          <Button variant="primary" icon={<RefreshIcon size={20} />} onClick={() => reset()}>
            Try Again
          </Button>
          <Link href="/">
            <Button variant="secondary" icon={<ArrowLeftIcon size={20} />}>
              Go Home
            </Button>
          </Link>
        </div>
      </Card>
    </main>
  );
}
