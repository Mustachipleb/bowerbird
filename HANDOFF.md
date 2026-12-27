# Bowerbird — Design Implementation Hand-off

**Date:** 2026-12-27
**From:** design/planning session
**For:** the build agent implementing the visual redesign

This document is the entry point for the redesign work. Read it, then read the
design plan and the source-of-truth documents below in full.

---

## 1. Read these first

1. [`docs/design.md`](./docs/design.md) — visual language, tokens, shells,
   page plans, constraints and the six implementation phases. **Source of
   truth for *how the interface should look and behave*.**
2. [`bowerbird-spec.md`](./bowerbird-spec.md) — product spec **v0.5**. Source
   of truth for *what* we are building and the hard principles.
3. [`docs/architecture.md`](./docs/architecture.md) — stack, repo layout,
   deployment, milestones. Source of truth for *how the system is built*.
4. This file — current state, settled design decisions, binding constraints,
   and the first task.

**Rule of precedence:** if a design idea conflicts with the product spec, the
spec wins. Never violate a hard principle; ask the human before changing a
decided item.

---

## 2. What Bowerbird is

An anti-gamification, anti-monetisation dating platform for Belgium: invite-only
national beta, 18+, nl/fr/en, co-op/non-profit funded (vzw/ASBL) and
donation-funded, PWA-first. Core pitch: courtship as care, not extraction. No
swipe economy, no desirability ranking, no pay-to-win. The app is designed to be
*finished with*.

The build is complete through **M6 — Launch readiness**: identity, bower,
matching, conversations, trust & safety, PWA/web push and public pages all
work and are tested. What remains open before launch is the operator/legal
checklist in [`docs/launch-checklist.md`](./docs/launch-checklist.md) — all
**[HUMAN]** items. The current work is a **visual and interaction redesign**:
the product is functionally complete but visually barebones (single narrow
column, placeholder controls, no navigation shell, no visual identity).

---

## 3. Binding product constraints (apply to the redesign too)

From spec §2 and throughout — treat as testable requirements. The redesign must
make these *visible*, never undermine them:

- **Bilateral opt-in only.** Interest is only ever "yes". Non-matches are silent
  to both sides; no visible rejection.
- **No public metrics.** No like counts, match counts, desirability scores,
  rankings, leaderboards, completion scores, progress bars, or popularity
  boosts. Do not add decorative counters or "X of Y" indicators.
- **No engineered urgency.** No streaks, FOMO notifications, countdown timers,
  scarcity, or "X liked you" bait.
- **Declared-only matching** (§4.2); no behavioural profiling or inferred
  traits. Introductions keep concrete "why you're seeing them" reasons, never
  a score or percentage.
- **Questionnaire is declarations, not a quiz.** No compatibility %, progress
  bars or badges.
- **Daily set of 3–5 people; at most 1 outgoing interest per day.**
- **No dark patterns** anywhere (DSA Art. 25). This includes deceptive visual
  affordances, hidden dismissal, guilt copy, fake urgency.
- **Designed to end.** No infinite feed, no re-engagement loops; quiet/empty
  states look intentional and kind, not broken or pushy.
- **Funding detached.** No ads, no data sales, no pay-to-win, no purchasable
  invites, no payment gating.
- **Privacy:** EU-only processing; no precise geolocation; strip EXIF/GPS;
  no third-party analytics/tracking (this includes **no Google Fonts or other
  external asset CDNs**); export and delete stay in the UI.
- **18+ only.**
- **nl / fr / en from day one.** No hardcoded user-facing strings; key parity
  is a CI gate (`pnpm i18n:check`). New copy must go in all three locales.
- **Accessibility:** WCAG 2.2 AA target — axe zero serious/critical is a CI
  gate, and the manual pass in `docs/accessibility.md` still applies.

---

## 4. Settled design decisions (do not reopen without asking)

Full detail in [`docs/design.md`](./docs/design.md) §2–§3. Summary:

- **Direction:** "naturalist's field notebook, in warm ink" — paper, ink,
  editorial serif headings, hairline rules, generous whitespace, small set of
  hand-drawn botanical/bower motifs.
- **Palette:** warm paper `#FAF5EE`, surface `#FFFDF9`, panel `#F1E8DC`, rule
  `#E0D4C3`, ink `#2A211B`, muted ink `#6E6157`, **terracotta primary**
  `#9C4221` (hover `#84351A`), olive secondary/success `#4C6440`, oxblood
  destructive `#8A2C2C`. No bower-blue. All text pairings verified ≥4.5:1.
  Tokens are semantic hex custom properties in `app/app.css`.
- **Typography:** self-host **Newsreader Variable** (latin + latin-ext, woff2;
  `font-src 'self'` is already in the CSP) for display/headings; system sans
  stack for body/UI. Do not use Google Fonts.
- **Motifs:** hand-authored inline SVG components in-repo, `aria-hidden`,
  `focusable="false"`, `currentColor`, no text baked into SVG.
- **Dark mode:** not shipped. Keep the site **Dark Reader friendly**: semantic
  hex tokens, no pure `#000`/`#fff`, `<meta name="color-scheme" content="light">`,
  `currentColor` SVGs, no text-in-images, no heavy opacity hacks on text.
  Manual Dark Reader check in Firefox during polish.
- **No UI kit / no new heavy dependency** — Tailwind v4 + hand-rolled
  primitives, consistent with the existing M1 decision. A small Fontsource
  package or committed woff2 subset for Newsreader is the only expected
  addition.
- **Route paths, URL structure and existing copy keys stay stable**; add new
  locale keys as needed.

---

## 5. Current repo state

- Build complete through M6; `pnpm lint`, `pnpm typecheck`, `pnpm test`,
  API e2e, browser e2e + axe, screenshot tour all wired in CI.
- New this session: [`docs/design.md`](./docs/design.md) (the design plan),
  linked from `README.md`. No visual code changed yet.
- Web app: `apps/web/app` — React Router v8 SPA, Tailwind v4, react-i18next
  (`nl`/`fr`/`en`), existing `components/ui/Button.tsx` + `Field.tsx`,
  `components/LandingPage.tsx`, per-route pages under `app/routes/`.
- Tailwind entry today is only `@import "tailwindcss";` in `app/app.css`.
- Production CSP: `apps/web/scripts/csp.mjs` — `style-src 'self'`, `img-src
  'self'`, `font-src 'self'`; per-build script hashes. No inline styles, no
  external requests.
- PWA/service worker precaches build artefacts only; **no runtime caching** —
  keep it that way (fonts/SVGs are build assets).
- 25 screenshot-tour PNGs in `docs/screenshots/` + `manifest.json` reflect the
  old design and are regenerated via
  `pnpm --filter @bowerbird/e2e screenshots`.

---

## 6. First task: Phase 1 — Foundations

**Goal:** establish the design system and primitives without changing page
flows yet. Follow [`docs/design.md`](./docs/design.md) §3.

Acceptance criteria:

- [ ] `app/app.css` defines the semantic colour, typography, radius, spacing
      and shadow tokens from `docs/design.md` §3 (Tailwind v4 `@theme`, plain
      hex values). Page background switches to `--color-paper`; base text and
      focus styles use the tokens.
- [ ] Newsreader Variable self-hosted (committed latin + latin-ext woff2 and
      `@font-face` in build CSS, or pinned `@fontsource-variable/newsreader`
      with only needed subsets). `font-display: swap`, `unicode-range`,
      `<meta name="color-scheme" content="light">`. Verify the production build
      loads the font under the existing CSP and the service worker precaches
      it; no external font requests.
- [ ] Typography scale utilities/variants implemented per §3.2 (display/hero,
      h1, h2, h3, body, small, eyebrow), serif on headings, sans on UI/body.
- [ ] Inline SVG motif set (`Sprig`, `BowerArc`, `CollectedDots`) —
      `aria-hidden`, `currentColor`, no hard-coded fills.
- [ ] Primitives in `apps/web/app/components/ui/`: `Button` (primary /
      secondary / quiet / destructive, sizes, 44px min target, focus ring),
      `Card`, `Notice`, `Chip`, `PageHeader`, `Prose`, `EmptyState`, `Dialog`
      (focus-trapped, Esc to close, labelled), `Field`/`Input`/`Select`/
      `Textarea`, `SkipLink`. Restyle `SectionCard` and the bower sections'
      shared inputs onto the new primitives without changing their accessible
      names/labels.
- [ ] Focus styles use `--color-focus`; `prefers-reduced-motion` respected;
      skip link present; no colour-only state signals.
- [ ] Existing unit tests pass; add/update Vitest coverage for any new
      primitive behaviour (e.g. Dialog focus handling). `pnpm lint`,
      `pnpm typecheck`, `pnpm build`, `pnpm i18n:check` pass.

**Explicitly out of scope for Phase 1:** shell layouts/navigation (Phase 2),
page redesigns (Phases 3–5), screenshot regeneration (Phase 6).

---

## 7. Roadmap after Phase 1

Follow the phases in [`docs/design.md`](./docs/design.md) §7:

- **Phase 2 — Shells:** public header/footer, member nav shell, auth letter
  shell, admin shell; wire into the `$lang` routes without changing URLs.
- **Phase 3 — Public surface:** landing hero, auth pages (invite, join,
  check-email, magic-link-error), funding/safety/guidelines/transparency.
- **Phase 4 — Core member flow:** account dashboard, bower editor with
  section nav, introductions cards.
- **Phase 5 — Conversations + admin:** conversations list/thread, neutral
  close confirmation dialog, moderation tables.
- **Phase 6 — Polish & proof:** empty states, nl/fr/en overflow pass,
  reduced-motion and Dark Reader checks, full quality gates incl. browser
  e2e + axe, regenerate the screenshot tour and update README screenshots.

One phase at a time; verify and commit at each phase boundary.

---

## 8. Working agreements for the redesign agent

- **Keep docs in sync.** If an implementation detail refines the design system
  (new token, changed component contract), update `docs/design.md` in the same
  commit. Record technical decisions that outlive the redesign in
  `docs/architecture.md`.
- **Ask before:** adding a third-party asset/font host, a new UI dependency,
  introducing any pattern that could read as a spec anti-pattern, or changing a
  decided designer choice (font, palette, dark mode).
- **Preserve meaning of tests.** Keep route paths, copy keys and accessible
  roles/names that e2e/axe tests rely on. If a selector must change, update the
  test deliberately — never weaken assertions.
- **i18n and accessibility are acceptance criteria, not polish.** New copy in
  nl/fr/en; check longest French/Dutch strings; keyboard paths, focus order,
  contrast and touch targets on every component.
- **CSP/PWA invariants hold:** no inline styles, no external requests, no
  runtime caching.
- **Git hygiene:** small focused commits per component/phase with clear
  messages; never commit `.idea/`, build artifacts, or screenshots until the
  Phase 6 tour regeneration.

---

## 9. Open questions for the human (non-blocking)

1. Final review of the motif SVG family once drawn in Phase 1 — flag if the
   human wants a more restrained or more illustrative set.
2. Whether the Phase 6 visual results warrant a brief `docs/design.md` update
   with token values as implemented.

---

## 10. Suggested opening message for the next agent

> Read `HANDOFF.md`, `docs/design.md`, `bowerbird-spec.md`, and
> `docs/architecture.md`. Then implement **Phase 1 — Foundations** as specified
> in the hand-off and `docs/design.md`: tokens, self-hosted Newsreader, motifs,
> primitives. Run the quality gates, commit as you go, and show me the result
> before starting Phase 2.
