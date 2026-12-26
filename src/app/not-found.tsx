import React from "react";
import Link from "next/link";
import Mascot from "@/components/Mascot";
import { Button, Card } from "@/components/design";
import { ArrowLeftIcon } from "@/components/icons";

export default function NotFound() {
  return (
    <main className="min-h-screen w-full flex items-center justify-center p-6 bg-cream text-ink">
      <Card variant="lavender" className="w-full max-w-lg flex flex-col items-center text-center gap-5">
        <Mascot variant="dinosaur" className="w-28 h-auto" sizes="112px" />
        <div className="space-y-2">
          <p className="font-heading text-caption text-deep-purple uppercase tracking-wider text-center">
            404 · Page Not Found
          </p>
          <h1 className="font-heading text-h1 text-deep-purple text-center">
            We couldn&apos;t find that page
          </h1>
          <p className="font-body text-body text-ink-soft text-center">
            Let&apos;s head back to the Kidzilla treehouse so you can keep exploring.
          </p>
        </div>
        <Link href="/">
          <Button variant="primary" size="main" icon={<ArrowLeftIcon size={20} />}>
            Back to Kidzilla Home
          </Button>
        </Link>
      </Card>
    </main>
  );
}
