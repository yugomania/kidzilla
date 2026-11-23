# KidHubby

KidHubby is a web-first (PWA) guided tutoring platform for children aged 5 to 8 (Grades 1 to 3). Each lesson follows a complete teaching loop: a vetted video, a simple AI explanation, practice, an assignment, and measurable progress that parents can see.

---

## 🏗️ Architecture: Modular Monolith

The codebase is organized as a modular monolith in `src/modules/` where each domain exposes only a public interface via its `index.ts`. Internal implementation details must not be imported across module boundaries:

- `identity`: Parent accounts, child profiles, and verifiable parental consent.
- `curriculum`: Grade levels (1–3), subjects (English, Math), strands, topics, lessons, and objectives.
- `content`: Content pipeline, video candidates, moderation status, approved resources.
- `sessions`: Lesson player state machine (`not_started` → `watching` → `explained` → `practising` → `assignment` → `completed`).
- `assessment`: Question bank, attempts, and per-objective mastery.
- `tutor`: AI Tutor Gateway, prompt assembly, moderation, and spend limits.
- `rewards`: Points, stars, daily streak, and badge projections.
- `analytics`: Precomputed summaries for the parent dashboard and append-only `learning_events`.

---

## 🚀 Getting Started

### Prerequisites
- Node.js 20+
- npm 10+

### Setup
1. Clone the repository.
2. Copy the environment configuration template:
   ```bash
   cp .env.example .env.local
   ```
3. Install dependencies:
   ```bash
   npm install
   ```

### Running Locally
Start the development server:
```bash
npm run dev
```
Open [http://localhost:3000](http://localhost:3000) with your browser.

---

## 🧪 Verification & CI Commands

KidHubby enforces strict CI validation on every push:
- **Lint:** `npm run lint`
- **Typecheck:** `npm run typecheck`
- **Tests:** `npm run test`
- **Production Build:** `npm run build`

---

## 📱 PWA Support

KidHubby is built as an installable Progressive Web App with mobile-first UI, large touch targets (minimum 48px), and app-shell caching for reliable loading.

---

## 📖 Documentation
- [PRD (Single Source of Truth)](./docs/PRD.md)
- [Decisions Log](./docs/DECISIONS.md)
- [Backlog](./docs/BACKLOG.md)
