# Bowerbird — Creative & Character Pass Hand-off

**Date:** 2026-12-27
**From:** design/planning session
**For:** the build agent implementing the next visual + interaction pass

This file supersedes the previous redesign hand-off. The product and the
design-system foundations are already in place; this pass is about giving the
interface more character and adding a few care-focused touches, without
breaking any hard product principle.

---

## 1. Read these first

1. [`docs/design.md`](./docs/design.md) — established visual language, tokens,
   shells, page plans and constraints. **Source of truth for the existing
   design system.** Phases 1–5 are implemented on `feat/design`; §7 Phase 6
   is still the final polish/proof gate.
2. [`bowerbird-spec.md`](./bowerbird-spec.md) — product spec **v0.5**. Source
   of truth for *what* Bowerbird is and the hard principles.
3. [`docs/architecture.md`](./docs/architecture.md) — stack, repo layout,
   deployment, decisions and milestones. Source of truth for *how* the system
   is built.
4. [`TODO.md`](./TODO.md) — the task list; §P6 is the actionable breakdown of
   this hand-off.
5. [`docs/known-issues.md`](./docs/known-issues.md) — local environment
   caveats (including the NixOS `pnpm` workaround).

**Rule of precedence:** if a creative idea conflicts with the product spec, the
spec wins. Never violate a hard principle. Ask the human before changing a
settled design decision or adding a new dependency/service.

---

## 2. What Bowerbird is & current repo state

Bowerbird is an anti-gamification, anti-monetisation dating platform for
Belgium: invite-only national beta, 18+, nl/fr/en, co-op/non-profit
(vzw/ASBL), donation-funded, PWA-first. Pitch: *courtship as care, not
extraction*. No swipe economy, no desirability ranking, no pay-to-win. The
app is designed to be *finished with*.

**Functional state:** complete through **M6 — Launch readiness** (identity,
bower, matching, conversations, trust & safety, PWA/web push, public pages,
GDPR export/erasure, backups, CI + browser e2e + axe). All code-side TODO
items P0–P4 are done. Remaining launch work is the human/legal/operator
checklist in [`docs/launch-checklist.md`](./docs/launch-checklist.md)
(TODO §P5).

**Visual state:** on branch `feat/design`, redesign phases 1–5 are committed:
tokens, self-hosted Newsreader, primitives, shells, and the public/member/
auth/admin surfaces are migrated. Still pending from that plan: **Phase 6 —
Polish & proof** (final overflow/reduced-motion/Dark Reader checks, full
gates, regenerated screenshot tour; `docs/screenshots/` still shows the old
design). This pass should treat those checks as the final acceptance gate.

The interface is now coherent, warm and accessible, but the human feedback is
that it reads a bit bland: the "naturalist's field notebook" direction is
present in tokens and headings, yet under-used in illustration, material
detail, editorial rhythm and brand identity. This pass fixes that.

---

## 3. Binding product constraints (apply to every idea)

From spec §2 and throughout — treat as testable requirements:

- **Bilateral opt-in only.** Interest is only ever "yes". Non-matches are
  silent to both sides; no visible rejection.
- **No public metrics.** No like counts, match counts, desirability scores,
  rankings, leaderboards, completion scores, progress bars, or popularity
  boosts. No decorative counters or "X of Y" indicators.
- **No engineered urgency.** No streaks, FOMO notifications, countdown
  timers, scarcity, or "X liked you" bait.
- **Declared-only matching** (§4.2); no behavioural profiling or inferred
  traits. Introductions keep concrete "why you're seeing them" reasons, never
  a score or percentage.
- **Questionnaire is declarations, not a quiz.** No compatibility %, progress
  bars or badges.
- **Daily set of 3–5 people; at most 1 outgoing interest per day.**
- **No dark patterns** anywhere (DSA Art. 25): no deceptive affordances,
  hidden dismissal, guilt copy, fake urgency.
- **Designed to end.** No infinite feed, no re-engagement loops; quiet/empty
  states look intentional and kind, not broken or pushy.
- **Funding detached.** No ads, no data sales, no pay-to-win, no purchasable
  invites, no payment gating.
- **Privacy:** EU-only processing; no precise geolocation; strip EXIF/GPS;
  no third-party analytics/tracking; no external asset/font/CDN requests.
  Export and delete stay in the UI.
- **18+ only.**
- **nl / fr / en from day one.** No hardcoded user-facing strings; key parity
  is a CI gate (`pnpm i18n:check`). New copy in all three locales.
- **Accessibility:** WCAG 2.2 AA target — axe zero serious/critical is a CI
  gate, and the manual pass in `docs/accessibility.md` still applies.

---

## 4. Settled design decisions (do not reopen without asking)

Full detail in [`docs/design.md`](./docs/design.md) §2–§3. Summary:

- **Direction:** "naturalist's field notebook, in warm ink" — paper, ink,
  editorial serif headings, hairline rules, generous whitespace, a small
  family of hand-drawn botanical/bower motifs.
- **Palette:** semantic hex custom properties in `app/app.css`; lightened
  2026-12-27 values (paper `#FBF8F2`, surface `#FFFEFB`, panel `#F5EEE2`, rule
  `#E7DCC9`, ink `#2A211B`, muted ink `#6E6157`, clay/terracotta `#9C4221`,
  clay hover `#84351A`, olive `#4C6440`, oxblood `#8A2C2C`, focus `#9C4221`).
  No bower-blue. All text pairings verified ≥4.5:1 (focus ring ≥3:1).
- **Typography:** self-hosted **Newsreader Variable** (latin + latin-ext
  woff2 under `apps/web/public/fonts/`) for display/headings; system sans
  stack for body/UI. No Google Fonts or external font hosts.
- **Motifs:** hand-authored inline SVG components in-repo, `aria-hidden`,
  `focusable="false"`, `currentColor`, no text baked into SVG, decorative only.
- **Dark mode:** not shipped. Keep Dark Reader friendly: semantic hex tokens,
  no pure `#000`/`#fff`, `<meta name="color-scheme" content="light">`,
  `currentColor` SVGs, no text-in-images, no heavy opacity hacks on text.
- **No UI kit / no new heavy dependency** — Tailwind v4 + hand-rolled
  primitives. Keep CSP invariants: `style-src 'self'`, `img-src 'self'`,
  `font-src 'self'`; no inline styles, no external requests, no runtime
  caching in the service worker.
- **Route paths, URL structure and existing copy keys stay stable**; add new
  locale keys as needed.

---

## 5. Accepted creative brief (human decisions, 2026-12-27)

The human reviewed a brainstorm and approved the direction below. **Do not
implement the deferred/skipped items** in this pass.

### In scope — build these

**A. Literal "field notebook" identity**
- **Real bowerbird mark:** a small hand-drawn bird arranging twigs/collected
  objects in the hairline ink language. Use as header/footer colophon, app
  icon/favicon, and a quiet stamp on auth/empty states. Update
  `apps/web/scripts/generate-icons.mjs` if icons change; keep manifest/PWA
  colour assertions intact.
- **Expanded illustration family:** beyond `Sprig`, `BowerArc`,
  `CollectedDots` — e.g. perched bird, pressed leaf, twig divider, key, sealed
  letter, folded note, small closed-notebook vignette. Same SVG rules;
  decorative; keep the set compact.
- **Paper as material:** double hairline rules, margin rules, subtle
  CSS-only paper grain/gradients, tinted/deckled panel treatments, italic
  serif captions, section eyebrows with a small rule + motif. All
  Dark-Reader-safe, CSP-safe, reduced-motion-safe.
- **Publication layouts for public pages:** pull quotes, drop caps,
  footnote-style asides, oversized serif numerals, broadsheet-style
  transparency tables. Trust pages should feel authored, not just documented.

**B. Key-screen moments**
- **Auth as correspondence:** lean into the "letter" card — paper fold,
  postmark/stamp motif, wax-seal check on confirmation. No fake expiry, no
  urgency copy, no deceptive affordances.
- **Conversations as letters, not chat:** localized date headings, italic
  serif openings, quiet rules between days, a composer that feels like
  writing a note. Keep the 10 s polling and protocol unchanged — no read
  receipts, online status or typing indicators.
- **The bower as a cabinet of curiosities:** specimen-page feel — photos in
  archival mats with photo-corner details, dealbreakers as labelled field
  tags, values as pressed specimens. Still **zero completion metric**.
- **Private "bower glyph":** a deterministic small illustration generated
  from a member's *declared* values/languages — twigs, leaves, berries
  arranged uniquely. **Guardrails:** personal decorative mark only; never a
  score, badge, comparison, public share or completeness signal; render only
  declared items (no empty slots), `aria-hidden`, no inferred traits.
- **Closing the notebook:** a deliberate end-of-day state on Today — quiet
  botanical divider, "that's everyone for today", and nothing pushing return
  or nagging about tomorrow. Preserve the anti-nagging posture.

**C. Care & trust touches**
- **Quiet hours / delivery window:** for opt-in courtesy notifications only
  (new match / new message email + push), let members choose when delivery may
  happen. **Never delay magic links or security mail.** Needs a small
  product/schema/contracts/API/UI change; default **off**, use
  `Europe/Brussels` for the national beta, validate and include in data
  export/retention docs. Keep it strictly a courtesy preference — no
  engagement optimisation.
- **Reading comfort:** an on-device preference for larger text / calmer
  motion (plus honouring OS settings), stored locally only, with an
  accessible control (e.g. account or a small settings area). No server
  storage, no analytics. Use a class/data attribute on `<html>` — no inline
  styles.
- **Illustrated "How introductions work" page:** public, plain-language,
  illustrated explanation of declared-only matching, one yes/day, silent
  non-matches. New public route (e.g. `/:lang/how-it-works`) or equivalent
  discoverable surface — add localized links, axe coverage and docs updates;
  do not change existing route paths.
- **Invite as a physical invitation:** locally rendered invitation card with
  the code shown once, localized copy-as-text, and optionally a locally
  generated QR code. **No external QR service, no tracking, never log the
  code**; a QR dependency needs approval / should be dependency-free.
- **Illustrated 404 / error / empty states:** small field-sketch vignettes
  with warm, restrained copy in nl/fr/en; states remain kind and intentional.
- **Public promises visual summary:** the anti-pattern promises (no swipes,
  no scores, no urgency, no ads) as quiet illustrated cards — no metrics,
  no urgency, no dark patterns.

### Deferred — do not build now (keep as "maybe in the future")
- **Resting mode** (quietly pausing introductions; no countdown/guilt/loss).
- **"Print my bower"** / printable GDPR export keepsake.
- **Printable manifesto** (one-page print versions of Funding & Promises /
  Community Guidelines).

### Skipped — do not implement
- **Seasonal or dated field notes** on Today (dated header / seasonal motif
  variant). The human explicitly skipped this.

---

## 6. Suggested execution order & first task

Follow TODO.md §P6 task by task; commit in small focused commits per task and
show the result at sensible boundaries. Suggested order:

1. **P6-1 — Brand mark + expanded illustration family.** Start here: the
   identity object and motif library unlock the rest of the pass.
2. **P6-2 — Paper/material system + publication layouts.**
3. **P6-3 — Public trust experiences** (illustrated how-it-works, promises
   summary).
4. **P6-4 — Key moments A:** auth correspondence, bower specimens, private
   glyph, illustrated error/empty states.
5. **P6-5 — Key moments B:** letter-style conversations, closing-the-notebook
   end-of-day state.
6. **P6-6 — Invitation card / copy / optional local QR.**
7. **P6-7 — Reading comfort** (client-only preference).
8. **P6-8 — Quiet hours / delivery window** (largest backend change; do after
   visual work, via Drizzle migration + contracts + API + tests).
9. **P6-9 — Final polish & proof:** complete `docs/design.md` Phase 6 checks,
   full quality gates, regenerate the 25-shot tour + manifest, update README
   screenshots and sync docs. Remember `docs/screenshots/` currently shows the
   old pre-redesign UI.

**Acceptance for the pass:** everything above stays within the spec/design
constraints; new copy exists in nl/fr/en; axe zero serious/critical; existing
tests keep their meaning (update deliberately where necessary); full
lint/typecheck/test/i18n/build + API e2e/integration + browser e2e + axe green;
production CSP and PWA invariants hold; screenshot tour regenerated from the
real build; docs record any refined decisions. The README status line is also
currently stale (says M5 — Trust) — correct it during final sync.

---

## 7. Working agreements

- **Keep docs in sync.** If implementation refines the design system (new
  token/motif/component contract) or adds a product preference (quiet hours,
  reading comfort), update `docs/design.md` and `docs/architecture.md` in the
  same commit; update privacy/export/retention docs if new member data is
  stored (quiet hours).
- **Ask before:** adding a third-party asset/font host, a new UI/QR
  dependency, introducing any pattern that could read as a spec
  anti-pattern, or changing a decided designer choice (font, palette, dark
  mode, no UI kit).
- **Preserve meaning of tests.** Keep route paths, copy keys and accessible
  roles/names that e2e/axe tests rely on. If a selector must change, update
  the test deliberately — never weaken assertions.
- **i18n and accessibility are acceptance criteria, not polish.** Check
  longest French/Dutch strings; keyboard paths, focus order, contrast and
  44px touch targets on every new element.
- **CSP/PWA invariants hold:** no inline styles, no external requests, no
  runtime caching. Any CSS-only texture must be in built CSS.
- **Git hygiene:** small focused commits; never commit `.idea/`, build
  artifacts, or screenshots until the final tour regeneration.

---

## 8. Open questions for the human (non-blocking; use sensible defaults)

1. Exact visual treatment of the bowerbird mark / illustration family — build
   a first set and review.
2. Quiet-hours details: default off and `Europe/Brussels` assumed; confirm if
   the human wants a different timezone model before the schema lands.
3. Whether the invite QR code is wanted in this pass, or copy-as-text is
   enough initially.
