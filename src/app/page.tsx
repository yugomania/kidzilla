import Link from "next/link";
import Image from "next/image";
import Mascot from "@/components/Mascot";
import styles from "./landing.module.css";
import { CheckIcon, LockIcon, PlayIcon, StarIcon } from "@/components/icons";

export default function HomePage() {
  return (
    <div className={styles.site}>
      {/* 1. Clean Navigation */}
      <header className={styles.header}>
        <div className={styles.headerInner}>
          <Link href="/" className={`${styles.brand} focus-ring rounded-sm`}>
            <StarIcon size={30} className="text-ink fill-gold" />
            <span>Kidzilla</span>
          </Link>

          <nav aria-label="Public navigation" className={styles.nav}>
            <a href="#subjects" className={`${styles.navLink} focus-ring rounded-sm`}>
              Subjects
            </a>
            <a href="#how-it-works" className={`${styles.navLink} focus-ring rounded-sm`}>
              How it works
            </a>
            <a href="#owl-companion" className={`${styles.navLink} focus-ring rounded-sm`}>
              Owl Tutor
            </a>
            <a href="#parents" className={`${styles.navLink} focus-ring rounded-sm`}>
              For parents
            </a>
            <a href="#faq" className={`${styles.navLink} focus-ring rounded-sm`}>
              FAQs
            </a>
          </nav>

          <div className={styles.navActions}>
            <Link href="/auth/login" className={`${styles.btnSecondary} focus-ring`}>
              Log in
            </Link>
            <Link href="/auth/signup" className={`${styles.btnPrimary} focus-ring`}>
              Get started
            </Link>
          </div>
        </div>
      </header>

      <main id="main-content" className={styles.main}>
        {/* 2 & 3. Hero: Large headline + prominent joyful children photography */}
        <section id="about" className={styles.hero}>
          <div className={styles.heroCopy}>
            <p className={styles.eyebrow}>
              <StarIcon size={18} className="fill-gold text-ink" />

            </p>
            <h1 className={styles.headline}>Where curious young minds grow every day.</h1>
            <p className={styles.lead}>
              Guided daily Mathematics and English lessons designed for young learners — combining
              vetted videos, friendly step-by-step explanations, playful practice, and calm parent
              visibility.
            </p>
            <div className={styles.heroActions}>
              <Link href="/auth/signup" className={`${styles.btnGold} focus-ring`}>
                <PlayIcon size={20} />
                <span>Create parent account</span>
              </Link>
              <Link href="/auth/login" className={`${styles.btnSecondary} focus-ring`}>
                Parent log in
              </Link>
            </div>
          </div>

          <div className={styles.heroVisual}>
            <div className={styles.decoOrbGold} aria-hidden="true" />
            <div className={styles.decoOrbTeal} aria-hidden="true" />
            <div className={styles.decoOrbCoral} aria-hidden="true" />
            <div className={styles.heroPhotoFrame}>
              <Image
                src="/assets/children/hero-learning.webp"
                alt="Two smiling young African children learning together at a sunlit table with a tablet and wooden counting blocks"
                width={1200}
                height={675}
                priority
                className={styles.photo}
              />
            </div>
            {/* Secondary dinosaur brand companion (subtle, not dominant) */}
            <div className={styles.companionChip}>
              <Mascot variant="dinosaur" className={styles.companionDino} sizes="48px" />
              <p className={styles.companionText}>
                Meet Dino inside the learning treehouse!
              </p>
            </div>
          </div>
        </section>

        {/* 4. Mathematics & English with child-centred imagery */}
        <section id="subjects" className="space-y-8">
          <div className={styles.sectionHeader}>
            <h2 className={styles.sectionTitle}>Built around core early learning</h2>
            <p className={styles.sectionSubtitle}>
              Two focused rooms — the Number Workshop for Mathematics and the Story Treehouse for
              English — matched to your child&apos;s working level.
            </p>
          </div>

          <div className={styles.subjectGrid}>
            <article className={styles.subjectCardMath}>
              <div className={styles.subjectPhotoWrap}>
                <Image
                  src="/assets/children/math-learning.webp"
                  alt="Smiling young African boy solving a counting puzzle with wooden blocks"
                  width={960}
                  height={640}
                  className={styles.photo}
                />
              </div>
              <span className={styles.subjectPill}>Number Workshop</span>
              <h3 className="font-heading text-h1 text-deep-purple">Mathematics</h3>
              <p className="font-body text-body text-ink">
                Build real number confidence through counting, place value, addition, subtraction,
                and playful visual puzzles crafted for Grades 1–3.
              </p>
            </article>

            <article className={styles.subjectCardEnglish}>
              <div className={styles.subjectPhotoWrap}>
                <Image
                  src="/assets/children/english-reading.webp"
                  alt="Young African girl and a friend reading an illustrated storybook together on cozy cushions"
                  width={960}
                  height={640}
                  className={styles.photo}
                />
              </div>
              <span className={styles.subjectPill}>Story Treehouse</span>
              <h3 className="font-heading text-h1 text-deep-purple">English</h3>
              <p className="font-body text-body text-ink">
                Strengthen phonics, sight words, reading comprehension, and sentence skills with
                calm audio-friendly prompts and gentle encouragement.
              </p>
            </article>
          </div>
        </section>

        {/* 5. How Kidzilla works */}
        <section id="how-it-works" className="space-y-8">
          <div className={styles.sectionHeader}>
            <h2 className={styles.sectionTitle}>How Kidzilla works</h2>
            <p className={styles.sectionSubtitle}>
              A simple daily rhythm designed so children aged 5–8 can complete a full lesson in 15
              to 20 minutes.
            </p>
          </div>

          <ol className={styles.stepsGrid}>
            <li className={styles.stepCard}>
              <span className={styles.stepBadge}>1</span>
              <h3 className="font-heading text-h2 text-deep-purple">Set up your family</h3>
              <p className="font-body text-body text-ink-soft">
                Create a parent account, review consent, add a child profile with no child email
                needed, and pick their starting level.
              </p>
            </li>
            <li className={styles.stepCard}>
              <span className={styles.stepBadge}>2</span>
              <h3 className="font-heading text-h2 text-deep-purple">Follow a guided lesson</h3>
              <p className="font-body text-body text-ink-soft">
                Watch a vetted lesson video, read a short explanation, practise with instant
                feedback, and finish a mini assignment.
              </p>
            </li>
            <li className={styles.stepCard}>
              <span className={styles.stepBadge}>3</span>
              <h3 className="font-heading text-h2 text-deep-purple">Track real progress</h3>
              <p className="font-body text-body text-ink-soft">
                Celebrate stars and stickers together while reviewing completed lessons, strengths,
                and topics needing revision.
              </p>
            </li>
          </ol>
        </section>

        {/* 6. Introduction to the Owl AI learning companion */}
        <section id="owl-companion" className={styles.owlPanel}>
          <div className="space-y-4">
            <span className={styles.eyebrow}>Safe AI Companion</span>
            <h2 className={styles.sectionTitle}>Meet Owl, your child&apos;s gentle study helper</h2>
            <p className="font-body text-body text-ink">
              Inside each lesson explanation, Owl offers simple hints and relatable examples grounded
              strictly in the lesson your child is studying — never open web browsing or unmoderated
              chat.
            </p>
            <ul className={styles.featureList}>
              <li className={styles.featureItem}>
                <CheckIcon size={22} className="text-forest shrink-0 mt-1" />
                <span>Hints and examples first, keeping explanations short and age-fit</span>
              </li>
              <li className={styles.featureItem}>
                <CheckIcon size={22} className="text-forest shrink-0 mt-1" />
                <span>No personal child data sent to AI providers</span>
              </li>
              <li className={styles.featureItem}>
                <CheckIcon size={22} className="text-forest shrink-0 mt-1" />
                <span>Built-in daily limits, safety moderation, and parent visibility</span>
              </li>
            </ul>
          </div>

          <div className={styles.owlArtBox}>
            <Mascot variant="owl" className={styles.owlImg} sizes="210px" />
            <p className="font-heading text-h2 text-deep-purple text-center">
              &ldquo;Let&apos;s try an example together!&rdquo;
            </p>
            <p className="font-body text-caption text-ink-soft text-center">
              Owl · Kidzilla AI Learning Companion
            </p>
          </div>
        </section>

        {/* 7. Parental supervision and progress tracking */}
        <section id="parents" className={styles.splitPanel}>
          <div className={styles.parentPhotoWrap}>
            <Image
              src="/assets/children/parent-child.webp"
              alt="Smiling African mother reviewing her young daughter's learning progress together on a tablet"
              width={960}
              height={640}
              className={styles.photo}
            />
          </div>

          <div className="space-y-4">
            <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-paper border-2 border-forest font-heading text-caption text-deep-purple">
              <LockIcon size={18} />
              <span>For Parents & Guardians</span>
            </span>
            <h2 className={styles.sectionTitle}>Designed with families in full control</h2>
            <p className="font-body text-body text-ink">
              Children stay safely inside their learning rooms behind a parent gate, while you see
              clear summaries of lessons completed, time spent, and suggested working-level updates.
            </p>
            <ul className={styles.featureList}>
              <li className={styles.featureItem}>
                <CheckIcon size={22} className="text-forest shrink-0 mt-1" />
                <span>Verifiable parental consent and zero child email addresses</span>
              </li>
              <li className={styles.featureItem}>
                <CheckIcon size={22} className="text-forest shrink-0 mt-1" />
                <span>Adjustable daily learning time limits per child</span>
              </li>
              <li className={styles.featureItem}>
                <CheckIcon size={22} className="text-forest shrink-0 mt-1" />
                <span>Human-reviewed videos and questions — no open YouTube browsing</span>
              </li>
            </ul>
          </div>
        </section>

        {/* 8. FAQs */}
        <section id="faq" className="space-y-6">
          <h2 className={styles.sectionTitle}>Frequently asked questions</h2>
          <div className={styles.faqList}>
            {[
              [
                "Who is Kidzilla designed for?",
                "Our curriculum is crafted for children aged 5 to 8 across Grades 1 to 3, with separate working levels for Mathematics and English.",
              ],
              [
                "Does my child need an email address?",
                "No. Accounts belong strictly to parents. Children use simple profiles protected by a parent gate.",
              ],
              [
                "What role do the dinosaur and owl mascots play?",
                "Dino welcomes children and celebrates achievements inside the learning treehouse, while Owl acts as the safe, lesson-focused AI learning companion.",
              ],
              [
                "Can I control how long my child learns each day?",
                "Yes. You can set a daily time limit for each child profile and adjust it anytime from your parent dashboard.",
              ],
            ].map(([question, answer]) => (
              <details key={question} className={styles.faqItem}>
                <summary className={`${styles.faqSummary} focus-ring rounded-sm`}>{question}</summary>
                <p className="font-body text-body text-ink-soft mt-2 max-w-[65ch]">{answer}</p>
              </details>
            ))}
          </div>
        </section>

        {/* 9. Final CTA */}
        <section className={styles.cta}>
          <h2 className={styles.ctaHeading}>Ready to start your child&apos;s next learning adventure?</h2>
          <p className={styles.ctaBody}>
            Create your parent account in minutes and explore the Kidzilla Number Workshop and Story
            Treehouse together.
          </p>
          <div className="flex flex-wrap gap-3">
            <Link href="/auth/signup" className={`${styles.btnGold} focus-ring`}>
              Create parent account
            </Link>
            <Link href="/auth/login" className={`${styles.btnSecondary} focus-ring`}>
              Parent log in
            </Link>
          </div>
        </section>
      </main>

      <footer className={styles.footer}>
        <div className={styles.footerInner}>
          <div>
            <p className="font-heading text-h2 text-deep-purple">Kidzilla</p>
            <p className="font-body text-caption text-ink-soft">
              Guided learning adventures for young children and their families.
            </p>
          </div>
          <nav aria-label="Footer navigation" className="flex flex-wrap gap-4">
            <a href="#subjects" className={`${styles.navLink} focus-ring rounded-sm`}>
              Subjects
            </a>
            <a href="#parents" className={`${styles.navLink} focus-ring rounded-sm`}>
              For parents
            </a>
            <a href="#faq" className={`${styles.navLink} focus-ring rounded-sm`}>
              FAQs
            </a>
            <Link href="/auth/login" className={`${styles.navLink} focus-ring rounded-sm`}>
              Log in
            </Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
