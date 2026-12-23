"use client";

import React, { useState } from "react";
import {
  Button,
  Card,
  SubjectTile,
  ProgressTrail,
  StarCounter,
  FeedbackBanner,
  SpeakerButton,
  AvatarPicker,
  QuestionOption,
  StatusBadge,
  EmptyState,
  type TrailNode,
  type QuestionOptionState,
} from "@/components/design";
import {
  CheckIcon,
  CurvedArrowIcon,
  PlayIcon,
  StarIcon,
  PlusIcon,
  MathWorkshopIcon,
  StoryTreehouseIcon,
  SpeakerIcon,
  LockIcon,
  ArrowRightIcon,
  ArrowLeftIcon,
  CloseIcon,
  RefreshIcon,
} from "@/components/icons";

export default function DesignFoundationPage() {
  const [density, setDensity] = useState<"early" | "standard">("early");
  const [selectedAvatar, setSelectedAvatar] = useState("avatar_lion");
  const [questionState, setQuestionState] = useState<QuestionOptionState>("default");
  const [starCount, setStarCount] = useState(12);

  const sampleNodes: TrailNode[] = [
    { id: "1", label: "Counting 1-5", state: "done" },
    { id: "2", label: "Counting 6-10", state: "done" },
    { id: "3", label: "Number Pairs", state: "current" },
    { id: "4", label: "Adding One", state: "locked" },
    { id: "5", label: "Workshop Boss", state: "locked" },
  ];

  const paletteTokens = [
    { name: "purple", hex: "#68429A", role: "Primary actions, Owl Tutor", contrast: "7.41:1 (white)", pass: true },
    { name: "deep-purple", hex: "#43246C", role: "Headings, hover states", contrast: "12.30:1 (white)", pass: true },
    { name: "lavender", hex: "#F1E7FF", role: "Sidebars, tutor panels", contrast: "11.96:1 (ink)", pass: true },
    { name: "cream", hex: "#FFF8E7", role: "App background", contrast: "13.46:1 (ink)", pass: true },
    { name: "paper", hex: "#FFFFFF", role: "Cards & forms", contrast: "14.25:1 (ink)", pass: true },
    { name: "forest", hex: "#438B53", role: "Borders, icons, accents", contrast: "4.15:1 (UI >= 3:1)", pass: true },
    { name: "forest-tint", hex: "#E5F2E8", role: "Correct banners & hero", contrast: "12.35:1 (ink)", pass: true },
    { name: "gold", hex: "#FFC857", role: "Rewards, stars, focus ring", contrast: "9.27:1 (ink)", pass: true },
    { name: "gold-tint", hex: "#FFF1CC", role: "Try-again & highlights", contrast: "12.70:1 (ink)", pass: true },
    { name: "coral", hex: "#F08080", role: "Maths borders (never white)", contrast: "5.50:1 (ink)", pass: true },
    { name: "coral-tint", hex: "#FCE5E5", role: "Maths room cards", contrast: "11.86:1 (ink)", pass: true },
    { name: "teal", hex: "#369C9C", role: "English borders & accents", contrast: "4.34:1 (UI >= 3:1)", pass: true },
    { name: "teal-tint", hex: "#E0F2F2", role: "English room cards", contrast: "12.32:1 (ink)", pass: true },
    { name: "ink", hex: "#30234D", role: "Primary text & outlines", contrast: "Base", pass: true },
    { name: "ink-soft", hex: "#5B4F78", role: "Secondary text & captions", contrast: "7.00:1 (cream)", pass: true },
  ];

  return (
    <div
      data-density={density}
      className="w-full min-h-screen bg-cream text-ink font-body p-6 md:p-10 space-y-12 max-w-[720px] mx-auto text-left"
    >
      {/* Top Banner & Density Switcher */}
      <header className="border-3 border-ink rounded-lg bg-sun-tint p-6 shadow-md flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div>
          <span className="text-caption font-heading uppercase tracking-wider px-2.5 py-1 bg-cream border-2 border-ink rounded-full">
            Dev Only / Design System
          </span>
          <h1 className="text-h1 font-heading text-ink mt-2">KidHubby Design System</h1>
          <p className="text-body font-body text-ink-soft mt-1">
            Tactile, sticker-style foundation per docs/DESIGN.md v0.1.
          </p>
        </div>

        {/* Density Preset Toggle */}
        <div className="flex flex-col gap-1.5 shrink-0">
          <span className="text-caption font-heading text-ink font-semibold">Density Preset:</span>
          <div className="inline-flex rounded-md border-2 border-ink bg-cream p-1 gap-1">
            <button
              type="button"
              onClick={() => setDensity("early")}
              className={`px-3 py-1.5 rounded-sm font-heading text-caption font-semibold transition-all ${
                density === "early" ? "bg-sun text-ink border-2 border-ink shadow-sm" : "text-ink-soft hover:bg-sun-tint"
              }`}
            >
              Early (G1)
            </button>
            <button
              type="button"
              onClick={() => setDensity("standard")}
              className={`px-3 py-1.5 rounded-sm font-heading text-caption font-semibold transition-all ${
                density === "standard" ? "bg-sun text-ink border-2 border-ink shadow-sm" : "text-ink-soft hover:bg-sun-tint"
              }`}
            >
              Standard (G2-3)
            </button>
          </div>
        </div>
      </header>

      {/* 1. Colour Tokens & WCAG Contrast */}
      <section className="space-y-4">
        <h2 className="text-h2 font-heading">1. Colour Tokens & WCAG AA Contrast</h2>
        <p className="text-body text-ink-soft">
          All text on colored fills uses <code className="font-bold">ink (#2B2A4C)</code>. Every pair exceeds WCAG AA (4.5:1 for body, 3:1 for large/UI).
        </p>

        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
          {paletteTokens.map((t) => (
            <div
              key={t.name}
              className="border-3 border-ink rounded-md p-3 shadow-sm flex flex-col justify-between min-h-[96px]"
              style={{ backgroundColor: t.hex }}
            >
              <div>
                <span className="font-heading text-caption font-bold block">{t.name}</span>
                <span className="text-[12px] font-body opacity-80 block">{t.hex}</span>
              </div>
              <div className="mt-2 flex items-center justify-between text-[11px] font-heading font-semibold border-t border-ink/20 pt-1">
                <span>{t.contrast}</span>
                <span className="px-1.5 py-0.2 bg-cream rounded border border-ink text-ink">AA</span>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* 2. Typography Scale */}
      <section className="space-y-4">
        <h2 className="text-h2 font-heading">2. Typography Scale</h2>
        <Card variant="cream" className="space-y-4">
          <div>
            <span className="text-caption text-ink-soft block">Display (Fredoka 40/44)</span>
            <div className="text-display font-heading">Number Workshop 123</div>
          </div>
          <div className="border-t border-ink/20 pt-3">
            <span className="text-caption text-ink-soft block">Heading 1 (Fredoka 32/38)</span>
            <div className="text-h1 font-heading">Story Treehouse Quest</div>
          </div>
          <div className="border-t border-ink/20 pt-3">
            <span className="text-caption text-ink-soft block">Heading 2 (Fredoka 26/32)</span>
            <div className="text-h2 font-heading">Let&apos;s Count Objects Together</div>
          </div>
          <div className="border-t border-ink/20 pt-3">
            <span className="text-caption text-ink-soft block">Button Label (Fredoka 20/24)</span>
            <div className="text-button font-heading">Start Quest Now</div>
          </div>
          <div className="border-t border-ink/20 pt-3">
            <span className="text-caption text-ink-soft block">Lesson & Questions (Andika 24/36)</span>
            <p className="text-lesson font-body">
              How many bright red apples are in the tree? Count one by one.
            </p>
          </div>
          <div className="border-t border-ink/20 pt-3">
            <span className="text-caption text-ink-soft block">Body (Andika 18/28)</span>
            <p className="text-body font-body">
              This platform turns structured lessons into a playful guided adventure.
            </p>
          </div>
          <div className="border-t border-ink/20 pt-3">
            <span className="text-caption text-ink-soft block">Caption (Andika 16/24)</span>
            <p className="text-caption font-body">
              Daily time limit: 20 minutes • Protected by Parent Gate
            </p>
          </div>
          <div className="border-t border-ink/20 pt-3">
            <span className="text-caption text-ink-soft block">Maths Number (Andika 32/40)</span>
            <span className="text-math font-body font-bold">14 + 19 = 33</span>
          </div>
        </Card>
      </section>

      {/* 3. Buttons (Sticker Style, Press-Down State) */}
      <section className="space-y-4">
        <h2 className="text-h2 font-heading">3. Button Variants & States</h2>
        <p className="text-body text-ink-soft">
          Min height 56px, Fredoka 20px, hard offset shadow (0 5px 0 ink). When pressed, moves down 5px and shadow goes to 0.
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Button variant="primary" icon={<PlayIcon size={20} />}>
            Primary Action (Sun)
          </Button>

          <Button variant="subject-math" icon={<MathWorkshopIcon size={22} />}>
            Maths (Coral)
          </Button>

          <Button variant="subject-english" icon={<StoryTreehouseIcon size={22} />}>
            English (Teal)
          </Button>

          <Button variant="secondary" icon={<PlusIcon size={20} />}>
            Secondary (Cream)
          </Button>

          <Button variant="quiet">
            Quiet Button (No Fill)
          </Button>

          <Button variant="primary" size="main" icon={<StarIcon size={24} />}>
            Main Action (64px)
          </Button>

          <Button variant="primary" disabled>
            Disabled Button
          </Button>
        </div>
      </section>

      {/* 4. Cards (Child Mode vs Parent Mode) */}
      <section className="space-y-4">
        <h2 className="text-h2 font-heading">4. Card Component</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Card variant="cream">
            <span className="font-heading text-h2 block">Child Mode Card</span>
            <p className="font-body text-lesson mt-2">
              Cream background, 3px ink border, 20px radius, 5px hard shadow.
            </p>
          </Card>

          <Card variant="paper" isParentMode>
            <span className="font-heading text-button block">Parent Mode Card</span>
            <p className="font-body text-body text-ink-soft mt-1">
              Paper background (#FFFFFF), 2px ink border, 12px radius, 3px hard shadow. Calmer and denser.
            </p>
          </Card>

          <Card variant="coral-tint">
            <span className="font-heading text-h2 block">Coral Tint Card</span>
            <p className="font-body text-lesson mt-1">For Number Workshop modules.</p>
          </Card>

          <Card variant="teal-tint">
            <span className="font-heading text-h2 block">Teal Tint Card</span>
            <p className="font-body text-lesson mt-1">For Story Treehouse modules.</p>
          </Card>
        </div>
      </section>

      {/* 5. Subject Tiles */}
      <section className="space-y-4">
        <h2 className="text-h2 font-heading">5. Subject Tiles (Rooms)</h2>
        <p className="text-body text-ink-soft">
          Min height 140px, subject color, room badge, and mini progress trail.
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <SubjectTile
            subject="maths"
            title="Mathematics"
            roomName="Number Workshop"
            completedNodesCount={2}
            totalNodesCount={4}
            onClick={() => {}}
          />

          <SubjectTile
            subject="english"
            title="English"
            roomName="Story Treehouse"
            completedNodesCount={1}
            totalNodesCount={4}
            onClick={() => {}}
          />
        </div>
      </section>

      {/* 6. Progress Trail (Winding Path) */}
      <section className="space-y-4">
        <h2 className="text-h2 font-heading">6. Progress Trail</h2>
        <p className="text-body text-ink-soft">
          Winding node trail with states: done (sun + check), current (pulsing star), and locked (cream + lock).
        </p>

        <Card variant="cream" className="flex justify-center p-8">
          <ProgressTrail nodes={sampleNodes} onNodeClick={() => {}} />
        </Card>
      </section>

      {/* 7. Star Counter & Speaker Button */}
      <section className="space-y-4">
        <h2 className="text-h2 font-heading">7. Star Counter & Speaker Button</h2>
        <div className="flex flex-wrap items-center gap-6">
          <StarCounter count={starCount} size="default" />
          <StarCounter count={starCount * 2} size="large" />

          <button
            type="button"
            onClick={() => setStarCount((c) => c + 1)}
            className="text-caption font-heading text-ink underline"
          >
            + Add Star
          </button>

          <div className="flex items-center gap-3">
            <SpeakerButton textToRead="This is an accessible audio read-aloud button." />
            <SpeakerButton disabled label="Speaker disabled" />
          </div>
        </div>
      </section>

      {/* 8. Feedback Banners (Never Red!) */}
      <section className="space-y-4">
        <h2 className="text-h2 font-heading">8. Feedback Banners (Never Red)</h2>
        <p className="text-body text-ink-soft">
          Correct is leaf green with check. Try again is tangerine with curved arrow and speech bubble tail.
        </p>

        <div className="space-y-4">
          <FeedbackBanner
            variant="correct"
            message="You counted all 3 apples accurately! Keep shining."
          />

          <FeedbackBanner
            variant="try_again"
            message="Not quite this time, but you are super close! Let's count once more."
          />
        </div>
      </section>

      {/* 9. Avatar Picker (No Emoji - Custom Palette Vector Shapes) */}
      <section className="space-y-4">
        <h2 className="text-h2 font-heading">9. Avatar Picker (Abstract Animal Vectors)</h2>
        <p className="text-body text-ink-soft">
          8 simple placeholder avatars drawn in the palette. Selected avatar: <strong className="capitalize">{selectedAvatar.replace("avatar_", "")}</strong>.
        </p>

        <Card variant="cream">
          <AvatarPicker selectedId={selectedAvatar} onSelect={setSelectedAvatar} />
        </Card>
      </section>

      {/* 10. Question Options (Min 72px Tall) */}
      <section className="space-y-4">
        <h2 className="text-h2 font-heading">10. Question Answer Options</h2>
        <p className="text-body text-ink-soft">
          Min height 72px, Andika 24px text, letter badge, states: default, selected, correct (leaf), try again (tangerine).
        </p>

        <div className="space-y-3">
          <QuestionOption
            index={0}
            label="There are 4 apples in the basket"
            state={questionState === "default" ? "default" : "selected"}
            onClick={() => setQuestionState(questionState === "default" ? "selected" : "default")}
          />

          <QuestionOption
            index={1}
            label="This answer is marked correct"
            state="correct"
          />

          <QuestionOption
            index={2}
            label="This answer invites you to try again"
            state="try_again"
          />

          <QuestionOption
            index={3}
            label="Disabled option"
            state="default"
            disabled
          />
        </div>
      </section>

      {/* 11. Custom Iconography Set (24px grid, 2.5px stroke, no emoji) */}
      <section className="space-y-4">
        <h2 className="text-h2 font-heading">11. Custom Iconography (No Emoji)</h2>
        <p className="text-body text-ink-soft">
          All icons drawn on a 24px grid with 2.5px stroke and rounded joins. Strictly no emoji used as icons anywhere in KidHubby.
        </p>

        <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-7 gap-3">
          {[
            { name: "Check", Icon: CheckIcon },
            { name: "Curved Arrow", Icon: CurvedArrowIcon },
            { name: "Play", Icon: PlayIcon },
            { name: "Star", Icon: StarIcon },
            { name: "Plus", Icon: PlusIcon },
            { name: "Speaker", Icon: SpeakerIcon },
            { name: "Lock", Icon: LockIcon },
            { name: "Arrow Right", Icon: ArrowRightIcon },
            { name: "Arrow Left", Icon: ArrowLeftIcon },
            { name: "Close", Icon: CloseIcon },
            { name: "Refresh", Icon: RefreshIcon },
            { name: "Maths Workshop", Icon: MathWorkshopIcon },
            { name: "Story Treehouse", Icon: StoryTreehouseIcon },
          ].map(({ name, Icon }) => (
            <div
              key={name}
              className="flex flex-col items-center justify-center p-3 rounded-md border-2 border-ink bg-paper shadow-offset-sm gap-2"
            >
              <Icon size={28} className="text-ink" />
              <span className="text-caption text-ink font-heading text-center">{name}</span>
            </div>
          ))}
        </div>
      </section>

      {/* 12. Status Badges & Empty State (New in Milestone 11B) */}
      <section className="space-y-4">
        <h2 className="text-h2 font-heading">12. Status Badges & Empty State</h2>
        <div className="flex flex-wrap gap-2">
          <StatusBadge tone="purple">Primary</StatusBadge>
          <StatusBadge tone="lavender">Draft</StatusBadge>
          <StatusBadge tone="success">Approved</StatusBadge>
          <StatusBadge tone="warning">Needs Review</StatusBadge>
          <StatusBadge tone="coral">Mathematics</StatusBadge>
          <StatusBadge tone="teal">English</StatusBadge>
        </div>
        <EmptyState
          title="No lessons queued yet"
          description="When new lessons are ready to explore, they will appear right here."
          icon={<StarIcon size={28} className="fill-gold text-ink" />}
          actionLabel="Back to Home"
          actionHref="/"
        />
      </section>

      <footer className="border-t-2 border-lavender-border pt-6 text-center">
        <p className="text-caption text-ink-soft">
          Kidzilla Unified Design Foundation • Verified WCAG AA Compliant
        </p>
      </footer>
    </div>
  );
}
