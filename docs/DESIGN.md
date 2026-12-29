# Kidzilla Design System (`docs/DESIGN.md`, v0.2)

This file is the single source of truth for how **Kidzilla** looks and feels.

## 1. Brand & Visual Direction
- **Official Product Name:** Kidzilla
- **Tone:** Warm, playful, trustworthy treehouse world for children aged 5–8 (Grades 1–3) with calm, scannable parent and admin dashboards.
- **Visual Language:** Soft lavender & purple brand identity paired with warm cream backgrounds, forest green nature accents, golden rewards, and selective coral (Mathematics) & teal (English) subject accents.

## 2. Colour Tokens (WCAG AA Validated)

| Token | Hex | Recommended Usage | Verified Contrast |
|---|---|---|---|
| `purple` | `#68429A` | Primary actions, active nav, Owl Tutor | White text: **7.41:1 (AAA)** |
| `deep-purple` | `#43246C` | Headings, active/hover states, borders | White text: **12.30:1 (AAA)** |
| `lavender` | `#F1E7FF` | Sidebars, tutor panel, highlight surfaces | Ink text: **11.96:1 (AAA)** |
| `lavender-border` | `#DFCFEE` | Soft card & input borders | Decorative border |
| `cream` | `#FFF8E7` | App background | Ink text: **13.46:1 (AAA)** |
| `paper` | `#FFFFFF` | Cards, forms, inputs | Ink text: **14.25:1 (AAA)** |
| `forest` | `#438B53` | Success borders, icons, nature accents (not small white/ink text) | White: **4.15:1** (UI/large >= 3:1) |
| `forest-tint` | `#E5F2E8` | Correct banners, hero card, success badges | Ink text: **12.35:1 (AAA)** |
| `gold` | `#FFC857` | Stars, rewards, focus rings, highlight badges | Ink text: **9.27:1 (AAA)** |
| `gold-tint` | `#FFF1CC` | Try-again banners, warning/highlight surfaces | Ink text: **12.70:1 (AAA)** |
| `coral` | `#F08080` | Maths borders & hover accents (**never white text**) | Ink text: **5.50:1 (AA)** |
| `coral-tint` | `#FCE5E5` | Maths room cards & badges | Ink text: **11.86:1 (AAA)** |
| `teal` | `#369C9C` | English borders & accents (not small white/ink text) | Ink: **4.34:1** (UI/large >= 3:1) |
| `teal-tint` | `#E0F2F2` | English room cards & badges | Ink text: **12.32:1 (AAA)** |
| `ink` | `#30234D` | Primary body text & dark outlines | On cream: **13.46:1 (AAA)** |
| `ink-soft` | `#5B4F78` | Secondary captions & helper copy | On cream: **7.00:1 (AAA)** |

### Rules
- Never place white text on `coral`, `gold`, `forest`, or `teal` for body/button copy.
- Use `forest-tint` and `teal-tint` with `ink` text for readable success/English surfaces.
- Every interactive control has a visible focus ring (`3px solid #30234D` + `0 0 0 3px #FFC857`).
- Minimum font size is **16px** everywhere (including `<small>` inside `OwlTutor`).

## 3. Typography
- **Headings & Buttons:** `Fredoka` (`600`), self-hosted via `next/font/google`.
- **Body, Lesson Text & Numbers:** `Andika` (`400`, `700`), self-hosted via `next/font/google`.
- Scale: `display` 40/46, `h1` 32/38, `h2` 26/32, `button` 20/24, `lesson` 24/36, `body` 18/28, `caption` 16/24, `math` 32/40.

## 4. Layout Architecture
- Root `.app-shell` is full-width (`width: 100%`) — no global `720px` clamp trapping desktop pages.
- **Public landing & Auth:** responsive full-width sections / split story-and-form layout.
- **Child learning environment:** comfortable centered reading column (`max-w-[1100px]` home/rooms, `max-w-[780px]` lesson player).
- **Parent & Admin dashboards:** full responsive sidebar layout (`lg:w-64` sticky sidebar, `max-w-[1440px]` main workspace).
- Touch targets: `min-h-[48px]` (standard), `56px` (buttons), `64px` (main actions), `72px` (question options).

## 5. Components (`src/components/design/`)
`Button`, `Card`, `SubjectTile`, `ProgressTrail`, `StarCounter`, `FeedbackBanner`, `SpeakerButton`, `AvatarPicker`, `QuestionOption`, `EmptyState`, `StatusBadge`.

## 6. Motion & Accessibility
- Press duration `150ms`, transitions `250ms` (`ease-out`).
- Full `prefers-reduced-motion: reduce` override in `globals.css`.
- Pinch-zoom enabled in `src/app/layout.tsx` viewport.
- Status always uses **icon + shape + colour**, never colour alone.
