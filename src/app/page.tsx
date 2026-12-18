import Link from "next/link";
import { Card } from "@/components/design";
import {
  CheckIcon,
  LockIcon,
  PlayIcon,
  StarIcon,
  StoryTreehouseIcon,
} from "@/components/icons";

export default function HomePage() {
  return (
    <div className="flex flex-col flex-1 p-4 sm:p-8 justify-between bg-treehouse-pattern min-h-screen">
      <div className="space-y-6">
        {/* Top Header */}
        <header className="pt-4 space-y-4">
          <div className="w-16 h-16 bg-sun rounded-md border-3 border-ink shadow-md flex items-center justify-center">
            <StarIcon size={34} className="text-ink fill-sun" />
          </div>
          <div className="space-y-1">
            <h1 className="font-heading text-display text-ink">KidHubby</h1>
            <p className="font-body text-body text-ink-soft max-w-[44ch]">
              A friendly learning treehouse for children aged 5 to 8 (Grades 1 to 3).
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
                Parents manage child profiles, consent and access. Children do not need their own email address.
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
                Designed for focused learning, with no ads and family-specific profiles.
              </p>
            </div>
          </Card>
        </section>
      </div>

      {/* Bottom CTAs */}
      <footer className="pt-6 pb-2 space-y-3">
        <Link href="/auth/signup" className="font-heading font-semibold rounded-md min-h-[64px] py-4 px-6 text-button bg-sun text-ink border-3 border-ink shadow-md focus-ring flex items-center justify-center gap-3 motion-safe:transition-transform active:translate-y-[5px] active:shadow-none">
          <PlayIcon size={22} />
          Create Parent Account
        </Link>

        <Link href="/auth/login" className="font-heading font-semibold rounded-md min-h-[56px] py-3.5 px-6 text-button bg-cream text-ink border-3 border-ink shadow-md focus-ring flex items-center justify-center hover:bg-sun-tint motion-safe:transition-transform active:translate-y-[5px] active:shadow-none">
          Parent Log In
        </Link>

        <p className="text-caption font-body text-ink-soft text-center pt-1">
          KidHubby • Parent Auth, Consent &amp; Child Profiles
        </p>
      </footer>
    </div>
  );
}
