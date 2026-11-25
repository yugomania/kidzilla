import Link from "next/link";
import { Button, Card } from "@/components/design";
import {
  CheckIcon,
  LockIcon,
  PlayIcon,
  StarIcon,
  StoryTreehouseIcon,
} from "@/components/icons";

export default function HomePage() {
  return (
    <div className="flex flex-col flex-1 p-6 justify-between bg-treehouse-pattern min-h-screen">
      <div className="space-y-6">
        {/* Top Header */}
        <header className="pt-4 space-y-3">
          <div className="w-16 h-16 bg-sun rounded-md border-3 border-ink shadow-md flex items-center justify-center">
            <StarIcon size={34} className="text-ink fill-sun" />
          </div>
          <div className="space-y-1">
            <h1 className="font-heading text-display text-ink">KidHubby</h1>
            <p className="font-body text-body text-ink-soft max-w-[44ch]">
              Guided daily tutoring for children aged 5 to 8 (Grades 1 to 3).
            </p>
          </div>
        </header>

        {/* Overview Cards */}
        <section aria-label="Platform highlights" className="space-y-4">
          <Card variant="cream" isParentMode className="flex items-start gap-4">
            <div className="w-11 h-11 rounded-sm bg-sun-tint border-2 border-ink flex items-center justify-center shrink-0">
              <StoryTreehouseIcon size={24} className="text-ink" />
            </div>
            <div>
              <h2 className="font-heading text-h2 text-ink">Structured Daily Learning</h2>
              <p className="font-body text-caption text-ink-soft mt-1">
                English and Mathematics tailored to your child&apos;s school grade and working level.
              </p>
            </div>
          </Card>

          <Card variant="cream" isParentMode className="flex items-start gap-4">
            <div className="w-11 h-11 rounded-sm bg-teal-tint border-2 border-ink flex items-center justify-center shrink-0">
              <LockIcon size={24} className="text-ink" />
            </div>
            <div>
              <h2 className="font-heading text-h2 text-ink">Parent-Owned &amp; Safe</h2>
              <p className="font-body text-caption text-ink-soft mt-1">
                Verifiable parental consent, minimal child profiles with no email, and a parent gate.
              </p>
            </div>
          </Card>

          <Card variant="cream" isParentMode className="flex items-start gap-4">
            <div className="w-11 h-11 rounded-sm bg-coral-tint border-2 border-ink flex items-center justify-center shrink-0">
              <CheckIcon size={24} className="text-ink" />
            </div>
            <div>
              <h2 className="font-heading text-h2 text-ink">Private by Design</h2>
              <p className="font-body text-caption text-ink-soft mt-1">
                No ads, no third-party tracking, and strict per-family database isolation.
              </p>
            </div>
          </Card>
        </section>
      </div>

      {/* Bottom CTAs */}
      <footer className="pt-6 pb-2 space-y-3">
        <Link href="/auth/signup" className="block">
          <Button
            type="button"
            variant="primary"
            size="main"
            icon={<PlayIcon size={22} />}
            className="w-full"
          >
            Create Parent Account
          </Button>
        </Link>

        <Link href="/auth/login" className="block">
          <Button type="button" variant="secondary" className="w-full">
            Parent Log In
          </Button>
        </Link>

        <p className="text-caption font-body text-ink-soft text-center pt-1">
          KidHubby • Parent Auth, Consent &amp; Child Profiles
        </p>
      </footer>
    </div>
  );
}
