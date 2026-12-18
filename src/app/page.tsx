import Link from "next/link";
import { Card } from "@/components/design";
import { CheckIcon, LockIcon, PlayIcon, StarIcon, StoryTreehouseIcon } from "@/components/icons";

const primary = "font-heading font-semibold rounded-md min-h-[64px] py-4 px-6 text-button bg-sun text-ink border-3 border-ink shadow-md focus-ring flex items-center justify-center gap-3 motion-safe:transition-transform active:translate-y-[5px] active:shadow-none";
const secondary = "font-heading font-semibold rounded-md min-h-[56px] py-3.5 px-6 text-button bg-cream text-ink border-3 border-ink shadow-md focus-ring flex items-center justify-center hover:bg-sun-tint motion-safe:transition-transform active:translate-y-[5px] active:shadow-none";

export default function HomePage() {
  return (
    <div className="flex flex-col flex-1 min-h-screen bg-cream">
      <header className="p-4 sm:p-6 border-b-2 border-ink space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link href="/" className="flex items-center gap-3 min-h-[48px] focus-ring rounded-sm">
            <StarIcon size={32} className="text-ink fill-sun" />
            <span className="font-heading text-h2">KidHubby</span>
          </Link>
          <Link href="/auth/login" className={secondary}>Log in</Link>
        </div>
        <nav aria-label="Public navigation" className="flex flex-wrap gap-x-5 gap-y-1 font-body text-caption">
          <a href="#about" className="inline-flex items-center min-h-[48px] underline focus-ring rounded-sm">About</a>
          <a href="#curriculum" className="inline-flex items-center min-h-[48px] underline focus-ring rounded-sm">Curriculum</a>
          <a href="#how-it-works" className="inline-flex items-center min-h-[48px] underline focus-ring rounded-sm">How it works</a>
          <a href="#parents" className="inline-flex items-center min-h-[48px] underline focus-ring rounded-sm">For parents</a>
          <a href="#faq" className="inline-flex items-center min-h-[48px] underline focus-ring rounded-sm">FAQs</a>
        </nav>
      </header>
      <main id="main-content" className="p-4 sm:p-8 space-y-10 flex-1">
        <section id="about" className="bg-treehouse-pattern rounded-lg p-4 sm:p-6 space-y-5">
          <div className="w-24 h-24 bg-sun-tint rounded-lg border-3 border-ink shadow-md flex items-center justify-center">
            <StoryTreehouseIcon size={64} />
          </div>
          <p className="font-heading text-caption text-ink">Ages 5–8 · Grades 1–3</p>
          <h1 className="font-heading text-display text-ink">Big adventures for little learners.</h1>
          <p className="font-body text-body text-ink max-w-[60ch]">Help your child explore English and Mathematics through guided daily lessons, practice questions and a playful learning treehouse.</p>
          <div className="grid gap-4 sm:grid-cols-2">
            <Link href="/auth/signup" className={primary}><PlayIcon size={22} /> Get started</Link>
            <Link href="/auth/login" className={secondary}>Parent log in</Link>
          </div>
        </section>
        <section id="curriculum" className="space-y-4">
          <h2 className="font-heading text-h1">Explore our subjects</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <Card variant="cream" className="space-y-2">
              <div className="bg-coral-tint rounded-sm p-3 font-heading text-h2">Mathematics</div>
              <p className="font-body text-body">Explore numbers, shapes and problem-solving in the Number Workshop.</p>
            </Card>
            <Card variant="cream" className="space-y-2">
              <div className="bg-teal-tint rounded-sm p-3 font-heading text-h2">English</div>
              <p className="font-body text-body">Build reading, vocabulary and language skills in the Story Treehouse.</p>
            </Card>
          </div>
        </section>
        <section id="how-it-works" className="space-y-4">
          <h2 className="font-heading text-h1">How it works</h2>
          <ol className="space-y-4">
            {["Create your parent account.", "Review parental consent and add a child profile.", "Choose the child’s grade and begin learning."].map((step, index) => (
              <li key={step} className="flex items-center gap-4 font-body text-body">
                <span className="w-12 h-12 rounded-full border-3 border-ink bg-sun flex items-center justify-center shrink-0 font-heading text-h2">{index + 1}</span>
                <span>{step}</span>
              </li>
            ))}
          </ol>
        </section>
        <section id="parents" className="space-y-4">
          <h2 className="font-heading text-h1">Built for families</h2>
          <Card variant="cream" isParentMode className="space-y-3">
            <LockIcon size={32} />
            <h3 className="font-heading text-h2">You stay in control</h3>
            <p className="font-body text-body">Manage child profiles, review consent and set daily learning limits from your parent account.</p>
          </Card>
          <Card variant="cream" isParentMode className="space-y-3">
            <CheckIcon size={32} />
            <h3 className="font-heading text-h2">See their progress</h3>
            <p className="font-body text-body">Follow completed lessons and learning progress as your child explores the curriculum.</p>
          </Card>
        </section>
        <section id="faq" className="space-y-4">
          <h2 className="font-heading text-h1">Frequently asked questions</h2>
          {[
            ["Who is KidHubby for?", "Our current curriculum is designed for children aged 5 to 8, in Grades 1 to 3."],
            ["Does my child need an email address?", "No. Parents create and manage child profiles."],
            ["Which subjects are available?", "English and Mathematics are the current subjects."],
            ["How do we start?", "Create a parent account, review consent and add your child’s profile."],
          ].map(([question, answer]) => (
            <details key={question} className="border-2 border-ink rounded-md p-4 bg-cream">
              <summary className="cursor-pointer min-h-[48px] py-2 font-heading text-button focus-ring rounded-sm">{question}</summary>
              <p className="font-body text-body mt-2">{answer}</p>
            </details>
          ))}
        </section>
        <section className="bg-sun-tint border-3 border-ink rounded-lg p-5 space-y-4">
          <h2 className="font-heading text-h1">Ready to explore?</h2>
          <Link href="/auth/signup" className={primary}>Create parent account</Link>
        </section>
      </main>
      <footer className="border-t-2 border-ink p-6 space-y-3">
        <p className="font-heading text-h2">KidHubby</p>
        <p className="font-body text-caption text-ink-soft">Guided learning for young children and their families.</p>
        <nav aria-label="Footer navigation" className="flex flex-wrap gap-4">
          <a href="#parents" className="min-h-[48px] inline-flex items-center underline focus-ring">For parents</a>
          <a href="#faq" className="min-h-[48px] inline-flex items-center underline focus-ring">FAQs</a>
          <Link href="/auth/login" className="min-h-[48px] inline-flex items-center underline focus-ring">Log in</Link>
        </nav>
      </footer>
    </div>
  );
}
