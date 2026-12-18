# Approved redesign direction (December 18, 2026)

The founder approved the new illustrated Kidzilla concept: purple, gold, green and warm cream, rounded cards and richer visual storytelling. This direction supersedes conflicting visual restrictions below for redesigned screens. Preserve accessibility, large touch targets, reduced motion, child safety and existing functional behavior. Public pages may use a full-width responsive shell; child lessons retain a readable content column. The first landing implementation uses existing treehouse SVG as a temporary illustration until dedicated approved artwork is integrated. Do not present mock data as real or advertise unavailable features.

# KidHubby DESIGN.md (v0.1)

Save this file as docs/DESIGN.md. It is the single source of truth for how KidHubby looks and feels. Where it conflicts with an agent's habits or defaults, this file wins.

## 1. Concept
KidHubby is a place, not a dashboard: a friendly treehouse where each subject is a room (Maths is the Number Workshop, English is the Story Treehouse). Progress is a trail the child walks along. Stars go into a sticker book. The look is tactile and chunky, like stickers and painted wooden toys, on a warm cream background.
Audience: children aged 5 to 8, many of whom read slowly or not at all. Every screen must work with pictures and audio first, words second.

## 2. Principles
1. One task per screen in child mode.
2. Picture first, then words, then audio on request.
3. Big, forgiving touch targets.
4. Wrong answers feel like an invitation to try again, never like punishment.
5. Colour is a code (each subject owns one), never the only signal.
6. Calm base, bold accents. The video and the question are the focus, not the decoration.
7. Parent mode uses the same system, calmer and denser.

## 3. Colour tokens
Use these as Tailwind theme tokens. Do not use the default Tailwind palette anywhere.

| Token | Hex | Use |
|---|---|---|
| cream | #FFF8EC | App background |
| paper | #FFFFFF | Parent-mode cards only |
| ink | #2B2A4C | Text, outlines, shadows |
| ink-soft | #5B5A7A | Secondary text on cream (parent mode and captions) |
| sun | #FFC233 | Primary action, rewards, stars |
| sun-tint | #FFF0C2 | Highlight backgrounds |
| coral | #FF6B4A | Maths |
| coral-tint | #FFE3DC | Maths backgrounds |
| teal | #1FB5A3 | English |
| teal-tint | #D5F3EF | English backgrounds |
| sky | #4DA3FF | Reserved for Science (later) |
| sky-tint | #DCEBFF | Science backgrounds |
| leaf | #5CC46B | Correct |
| tangerine | #FF9F43 | Try again (never red) |

**Rules:**
- Text on any coloured fill is `ink`, never white. White text on coral or teal does not meet contrast.
- Never use pure black or pure white as a page background.
- No gradients. Flat colour only.
- The agent must measure the contrast ratio for every text and background pair and record the results in DECISIONS.md. Target WCAG AA: 4.5:1 for body text, 3:1 for large text (24px and above, or 19px bold) and for icons and outlines. If a pair fails, adjust the token and tell me.

## 4. Typography

| Role | Font | Size / line height | Weight |
|---|---|---|---|
| Display | Fredoka | 40 / 44 | 600 |
| Heading 1 | Fredoka | 32 / 38 | 600 |
| Heading 2 | Fredoka | 26 / 32 | 600 |
| Button label | Fredoka | 20 / 24 | 600 |
| Lesson text and questions | Andika | 24 / 36 | 400 |
| Body | Andika | 18 / 28 | 400 |
| Caption | Andika | 16 / 24 | 400 |

- Fonts are self-hosted through next/font. No external font requests.
- No text below 16px anywhere. Questions and answer options are never below 24px.
- Numbers in maths questions use Andika at 32px or larger.
- Left-aligned text only. No justified text. Maximum line length 60 characters.

## 5. Shape, depth and spacing

| Token | Value |
|---|---|
| radius-sm | 12px |
| radius-md | 20px |
| radius-lg | 28px |
| border-child | 3px solid ink (#2B2A4C) |
| border-parent | 2px solid ink (#2B2A4C) |
| shadow-sm | 0 3px 0 #2B2A4C |
| shadow-md | 0 5px 0 #2B2A4C |
| shadow-lg | 0 8px 0 #2B2A4C |
| spacing scale | 4, 8, 12, 16, 24, 32, 48, 64 px |

- Shadows are hard offsets with no blur. No soft or blurry shadows anywhere.
- Pressed state: the element moves down by the shadow height and the shadow goes to 0.
- Touch targets: 48px minimum, 56px for buttons, 64px for the main action on a screen. At least 12px between adjacent targets.

## 6. Motion
- Durations: 150ms for presses, 250ms for transitions. Easing: ease-out.
- One celebration moment per completed lesson (stars burst, about 1.2 seconds). Nothing loops while a video plays.
- Every animation is disabled or reduced under prefers-reduced-motion.
- No auto-playing sound. Audio only plays when a child taps a speaker button.

## 7. Icons and illustration
- No emoji as icons, anywhere.
- Custom SVG icon set, 2.5px stroke, rounded caps and joins, ink colour, drawn on a 24px grid. Keep them in one folder, src/components/icons.
- The mascot and the main illustrations will come from an illustrator. Until then, use clearly labelled neutral placeholder shapes. Do not generate a mascot or character in code.
- Background pattern: a subtle geometric pattern inspired by West African textile design, drawn as an SVG at very low contrast. Only on large backgrounds such as the home screen. Never behind text, questions or video.

## 8. Components to build
Every component needs: default, pressed, focus, disabled states and a reduced-motion variant where it animates.
- **Button:** variants primary (sun), subject (coral or teal), secondary (cream with outline), quiet (no fill). Min height 56px, Fredoka 20px, optional leading icon.
- **Card:** cream or tint fill, 3px ink border, radius-md, shadow-md.
- **SubjectTile:** large tile in the subject colour, illustration slot, subject name, small progress trail. Minimum 140px tall.
- **ProgressTrail:** a winding path of nodes, with states done (filled sun with check), current (larger, pulsing only when motion is allowed), and locked (outlined, with a lock icon). Not a percentage bar.
- **StarCounter:** star icon plus a number, 24px or larger.
- **FeedbackBanner:** two variants. Correct: leaf green, check icon, rounded shape. Try again: tangerine, curved-arrow icon, different shape (for example a speech-bubble tail). Never red. Message copy is short and kind.
- **SpeakerButton:** circular, 56px, speaker icon, with an accessible label. Placeholder behaviour for now (no audio yet).
- **AvatarPicker:** 8 simple placeholder avatars (abstract animal shapes in the palette), selectable with a clear selected state.
- **QuestionOption:** large answer button (minimum 72px tall) with a selected and a correct and a try-again state.

## 9. Layout and density
- Mobile first, designed at 360px wide, scaling up to tablet and desktop. Content column maximum 720px in child mode.
- Child mode: no small-text navigation, no hamburger menus. Navigation is large icon buttons with labels.
- Density setting with two presets: early (Grade 1: larger type, more space, more pictures) and standard (Grades 2 and 3). Implement as a CSS variable set on the child shell.
- Parent mode: same tokens, calmer. Paper cards with 2px borders and the smaller shadow, body text 16 to 18px, normal information density. It must look like a trustworthy progress report, not a game.

## 10. Accessibility
- Visible focus ring on every interactive element: 3px ink outline plus a 3px sun ring offset by 2px.
- Never use colour as the only signal (icon and shape too).
- Do not disable pinch-zoom. Remove userScalable=false from the viewport.
- Every instruction in child mode has an associated SpeakerButton.
- All images and icons have text alternatives or are marked decorative.

## 11. Do not
- No purple or blue gradients, glassmorphism, soft blurry card shadows or neon glows.
- No default Tailwind or shadcn look. Restyle everything to this spec.
- No Inter, Poppins or system-font look in child mode.
- No emoji as icons, no stock illustration, no generic SaaS dashboard layouts in child mode.
- No red for wrong answers.
- No looping animations near video.
- No decoration that competes with the lesson content.

## 12. Acceptance for the design foundation
- A dev-only /design page shows every component in every state, in both child density presets, and the parent-mode card.
- Contrast results for every text and background pair are recorded in docs/DECISIONS.md.
- Lint, typecheck, tests and build pass.
- The page is checked at 360px, tablet and desktop widths.

## 13. Open items for the founder
- Mascot name and character design (commission an illustrator).
- Exact copy for the Try again messages.
- Final icon set review after the first build.
