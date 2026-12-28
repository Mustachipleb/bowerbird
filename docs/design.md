# Bowerbird — Visual & Interaction Design Plan

> Status: proposed design direction, ready to implement in phases. Source of
> truth for product constraints remains [`bowerbird-spec.md`](../bowerbird-spec.md);
> stack/layout decisions remain in [`architecture.md`](./architecture.md).

## 0. Problem

The product is functionally complete through M6, but the interface is still at
a functional bootstrap level: every page is a single `max-w-prose` column on
`stone-50`, actions are `emerald-800`, form controls are browser defaults, there
is no shared header/navigation shell, and desktop-width layouts do not use the
available space. It reads like an internal tool rather than a calm, crafted,
trustworthy place for something personal.

The redesign makes the product's ethos — slow, deliberate, crafted, local,
non-commercial — visible in the interface **without** introducing any pattern
the spec forbids.

## 1. Direction — "the naturalist's field notebook, in warm ink"

A tactile, printed-ephemera language: warm paper, dark ink, terracotta and
olive, editorial serif headings, hairline rules, generous whitespace and a
small family of hand-drawn botanical/bower motifs (inline SVG, `aria-hidden`,
`currentColor`).

Why it fits:

- **Anti-gamification by material** — paper, ink and letters do not naturally
  host counters, streaks, badges or swipe decks.
- **Warmth without dating-app clichés** — no neon pink/red, no glossy gradients,
  no urgency. Terracotta + olive + cream reads as human and grown-up.
- **Non-profit credibility** — considered and institutional, not cold.
- **The bowerbird metaphor** — craft, patience, a few collected objects placed
  with care.

## 2. Decisions (settled)

| Topic | Decision |
| --- | --- |
| Heading webfont | **Self-host Newsreader Variable** (latin + latin-ext woff2, `font-src 'self'` already allows it). See §3.2. |
| Body/UI font | System sans stack (`ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, "Noto Sans", sans-serif`) — zero extra weight, strong Dutch/French coverage. |
| Palette | **Warm paper + ink + terracotta primary**, olive secondary/success, oxblood destructive. No bower-blue. |
| Motifs | Hand-authored inline SVG components in-repo, `aria-hidden`, `currentColor`, decorative only. |
| Dark mode | **Not shipped.** Tokens are structured so Dark Reader works cleanly; no dark-theme stylesheet. |

## 3. Design system

### 3.1 Colour tokens

Defined as hex custom properties in `app/app.css` via Tailwind v4 `@theme`
(plain hex rather than `oklch` so Dark Reader and older tooling parse them
reliably). Every use goes through a semantic token, never raw palette values.

**2026-12-27 lightening pass (human review):** the original surfaces read
darker than a "light" theme should ("dark academia" cream + deep ink +
saturated terracotta). Surfaces and tints were lifted one notch — paper,
surface, panel, rule and the three soft tints — while every text and accent
hue (ink, ink-muted, clay, olive, oxblood, ochre, focus) stayed put. Every
pairing below was re-verified ≥4.5:1 after the change (text) / ≥3:1 (focus
ring). The theme is now honestly light: warm paper, not cream.

| Token | Value | Role |
| --- | --- | --- |
| `--color-paper` | `#FBF8F2` | Page background |
| `--color-surface` | `#FFFEFB` | Cards, inputs, raised surfaces |
| `--color-panel` | `#F5EEE2` | Tinted sections, why-panels, empty states |
| `--color-rule` | `#E7DCC9` | Hairline borders/dividers |
| `--color-ink` | `#2A211B` | Primary text (14.9:1 on paper) |
| `--color-ink-muted` | `#6E6157` | Secondary text, helper copy (5.6:1 on paper, 5.2:1 on panel) |
| `--color-clay` | `#9C4221` | Primary action, emphasis (6.2:1 on paper; 6.5:1 with white text) |
| `--color-clay-hover` | `#84351A` | Primary hover/active (8.4:1 with white) |
| `--color-clay-soft` | `#F8EBE1` | Clay-tinted notice/selection background (pair with ink or clay text, not white) |
| `--color-olive` | `#4C6440` | Secondary accent, positive/saved/selected states, checklist marks (6.2:1 on paper) |
| `--color-olive-soft` | `#EDF2E8` | Olive-tinted selected/success background |
| `--color-ochre` | `#6B5310` | Warning iconography/text (6.4:1 on ochre-soft) |
| `--color-ochre-soft` | `#F7EFDF` | Warning tint |
| `--color-oxblood` | `#8A2C2C` | Destructive actions only (erasure, close/confirm); always with an explicit text label |
| `--color-oxblood-hover` | `#742525` | Destructive hover (10.3:1 with white) |
| `--color-focus` | `#9C4221` | Focus ring (same as clay; 3:1+ against paper/surface) |

Selection/focus/status never relies on colour alone: add an icon, checkmark,
border weight or text.

### 3.2 Typography

**Candidate evaluation** (variable, OFL, latin-ext, readable at heading sizes,
warm not trendy, reasonable subset size):

- **Newsreader (chosen)** — Production Type, variable `opsz` + `wght`,
  editorial warmth, excellent italics, strong latin-ext (French/Dutch
  diacritics), reads as considered journalism rather than startup. One woff2
  for 400–700 covers all headings.
- Literata — very good e-reader face, slightly more bookish/heavy.
- Source Serif 4 — sturdy and neutral, a little corporate.
- Fraunces — charming but playful/trendy; `SOFT`/`WONK` axes risk feeling
  gimmicky and the file is larger.
- Crimson Pro / EB Garamond — elegant but too delicate at small sizes.

**Implementation:** add `@fontsource-variable/newsreader` (pin version) or
commit the latin + latin-ext woff2 files under `apps/web/public/fonts/` with a
`@font-face` declaration (`font-display: swap`, `unicode-range`). Prefer the
committed-subset route if the package pulls unnecessary subsets; verify the
built CSS only references `self` URLs and the font is precached as a build
asset (no runtime caching). `font-src 'self'` is already in the CSP
(`apps/web/scripts/csp.mjs`).

**Scale** (fluid via `clamp()` for display/h1 only):

| Token | Size / line-height | Use |
| --- | --- | --- |
| display | 40–48 / 1.1 | Landing hero (serif) |
| h1 | 30–36 / 1.15 | Page titles (serif) |
| h2 | 22–24 / 1.25 | Section titles (serif) |
| h3 | 18 / 1.35 | Card titles (serif or sans-semibold) |
| body | 16 / 1.6 | Body copy (sans) |
| small | 14 / 1.5 | Helpers, metadata, captions |
| eyebrow | 12–13 / 1.2, tracking 0.08em, uppercase | Wordmark labels, section kickers |

Body measure capped at ~65ch (`max-w-prose`); editor columns and cards may be
wider. Headings use `text-wrap: balance`; paragraphs `text-wrap: pretty`.

### 3.3 Shape, elevation, spacing, motion

- Radius: 2px inputs/buttons (printed feel), 6px cards, 999px chips only for
  removable/selectable filters.
- Elevation: 1px `rule` border on most cards; one soft warm shadow
  (`0 1px 2px rgb(42 33 27 / 0.06)`) for floating/dialog surfaces only.
- Spacing: 4px grid; section rhythm 32px mobile / 48–64px desktop.
- Motion: 150–200ms colour/opacity transitions only; no entrance animations,
  no skeleton shimmer, no progress bars. All motion disabled under
  `prefers-reduced-motion: reduce`.

### 3.4 Primitives (`apps/web/app/components/ui/`)

Extend/replace existing `Button` and `Field`, add:

- `Button` variants: `primary` (clay), `secondary` (bordered clay text on
  surface), `quiet` (underline/text), `destructive` (oxblood, explicit label,
  confirmation dialog required); sizes sm/md/lg; min 44px touch target.
- `Card`, `CardHeader`, `Notice` (info with clay, success/saved with olive,
  warning with ochre tint — each carries an icon), `Chip` (selected state uses
  olive-soft + checkmark, not colour alone), `PageHeader` (eyebrow + serif h1 +
  lede + optional back link), `Prose` (public-page rich text), `EmptyState`
  (motif + short copy + optional action), `Dialog` (focus-trapped confirm),
  `Field`/`Input`/`Select`/`Textarea` with consistent error text, `SkipLink`.
- `SectionCard` restyled on the new tokens while preserving its accessible
  names/labels so existing tests keep meaning.
- Motif set (expanded by the character pass, §3.6): the brand mark
  `BowerbirdMark` plus `Sprig`, `BowerArc`, `CollectedDots`, `PerchedBird`,
  `PressedLeaf`, `TwigDivider`, `Key`, `SealedLetter`, `FoldedNote`,
  `NotebookVignette` — inline SVG, `aria-hidden`, `focusable="false"`,
  `currentColor`, max ~8–12KB combined (contract-tested in
  `apps/web/test/motifs.test.tsx`). The set stays small and is reused
  deliberately: the story motifs belong to specific moments
  (correspondence, the notebook, invitations), never as noise on every card.

### 3.5 Implementation notes (Phase 1, 2026-12-27)

What the first implementation pass refined (docs stay the source of truth —
these are deltas, not new decisions):

- **Font route taken:** committed subset, not the Fontsource runtime package
  — the latin + latin-ext `wght` (normal) variable woff2 files from
  `@fontsource-variable/newsreader` 6.0.1, committed under
  `apps/web/public/fonts/` next to their OFL licence, with the two
  `@font-face` rules in `app/app.css` (`font-display: swap`, per-subset
  `unicode-range`, weight range 200–800 as the variable file declares). The
  build CSS references only `/fonts/…` URLs; both files are in the service
  worker precache (see the injectManifest glob note in
  `docs/architecture.md`).
- **Tokens added during implementation** (now folded into the §3.1 table):
  `--color-oxblood-hover` (destructive hover — the original table fixed only
  the resting oxblood), and `--color-ochre`/`--color-ochre-soft` (the
  warning-notice tint §3.4 names). The lightening pass of 2026-12-27 lifted
  the surface/tint values recorded there; see the §3.1 note.
- **`Button`:** `ghost` is kept as a deprecated alias of `quiet` so existing
  call sites compile unchanged; sm/md/lg all render at ≥44px min-height
  (the size difference is padding/typography, not target height).
- **`Dialog`:** hand-rolled focus trap rather than native `<dialog>` — the
  happy-dom test environment has no top layer, and the trap (focus-in,
  focus-restore, Tab cycling, Esc, `aria-labelledby`) is contract-tested in
  `apps/web/test/dialog.test.tsx`.
- **`Field`:** added `TextareaInput`; the existing exports
  (`Field`/`TextInput`/`SelectInput`/`CheckboxField`) and their
  `aria-invalid`/`aria-describedby`/`role="alert"` wiring are unchanged.
- **Skip link:** rendered once in `root.tsx`'s `Layout` (label
  `a11y.skipToContent`, nl/fr/en); page `<main>` elements carry `id="main"`
  as they are converted — landing and the error boundary already do.

### 3.6 Implementation notes (character pass P6-1, 2026-12-28)

The brand mark and the expanded illustration family (HANDOFF §5A):

- **The mark:** `BowerbirdMark` — a bowerbird, neck bent down, beak at the
  arrangement of twigs, berries and pebbles it is placing; the product's
  namesake in one hairline gesture (64×64 viewBox, stroke 1.5). Wiring:
  the wordmark lockup in the public/member/admin headers, the colophon stamp
  in the public and member footers, and the stamp on the auth letter card
  (which previously carried `Sprig`). Decorative everywhere — the text
  carries the name; `aria-hidden` + `focusable="false"` per §3.4.
- **The icon route:** `scripts/generate-icons.mjs` re-rendered around the
  mark as a **bolder sibling** of the hairline art — solid ink silhouette
  (body, bent head, tail wedge, beak, legs) with the arrangement in clay on
  the warm-paper tile, plus a paper-coloured eye. Hairlines vanish at 16px;
  silhouettes do not. The manifest colours are unchanged
  (theme `#9c4221`, background `#fbf8f2` — the tile and the arrangement now
  match them), so the PWA manifest/e2e assertions stay intact; the maskable
  safe-zone inset is unchanged. Re-run `node scripts/generate-icons.mjs`
  after any art change; output is committed brand asset, never a build step.
- **Favicon:** `root.tsx` links `/icons/icon-192.png` (`rel="icon"`) — the
  same committed PNG, no extra asset and no external request.
- **Family:** `PerchedBird`, `PressedLeaf`, `TwigDivider`, `Key`,
  `SealedLetter`, `FoldedNote`, `NotebookVignette` join `Sprig`, `BowerArc`,
  `CollectedDots` in `components/ui/motifs.tsx` (one module, one rule set;
  ~10KB with comments, inside the §3.4 budget). They enter the pages with
  the moments that use them (P6-3…P6-5), not all at once.

### 3.7 Implementation notes (character pass P6-2, 2026-12-28)

Paper as material and publication layouts (HANDOFF §5A):

- **Material system, built CSS only** (`app.css` `@layer components`, so the
  CSP proof test keeps proving "no inline styles"): `rule-double-t/-b`
  (printed-plate double hairlines), `paper-grain` (cross-hatched fibre at
  ~2% ink — background texture, never an opacity hack on text),
  `margin-rule` (a soft clay hairline down the reading column from `md`
  up), `plate-panel` (tinted plate framed by double rules), `caption-serif`
  (italic serif marginalia), `drop-cap` (`::first-letter`), `pull-quote`,
  `footnote-aside`, `numeral-serif`, `broadsheet` (table rules),
  `steps-serif` (serif list markers — list semantics untouched),
  `principles-list` (double hairline separators). No motion anywhere in the
  layer, so `prefers-reduced-motion` is satisfied by construction; every
  paint uses the §3.1 tokens (Dark Reader friendly).
- **Reading column as paper:** `PublicPage`'s article carries `paper-grain`
  + `margin-rule` and a `ledeDropCap` prop (publication drop cap on the
  lede); the four trust pages opt in.
- **New primitives:** `Eyebrow` (rule + tracked label + optional motif),
  `PullQuote` (double-ruled italic serif excerpt), `Footnote` (sprig
  marginalia aside).
- **Page treatments (copy keys, section ids, heading order and table
  scopes all preserved):** funding — promises checklist on a plate with an
  eyebrow, pull quote, footnote aside for the financials note, serif step
  numerals for the dues process; safety — the model-as-built checklist on a
  plate + pull quote; guidelines — co-creation status as a plate, pull
  quote, principles separated by double hairlines; transparency — figures
  as oversized serif numerals, period line as an italic caption, the two
  breakdowns as broadsheet tables (the `role="region"` scroll wrappers and
  `scope="row"` labels untouched).
- **New copy (nl/fr/en, parity 581×3):** three pull quotes + two plate
  eyebrows — short, crafted sentences; nothing decorative-only.
- **The paper material reaches the API too** (2026-12-28): the emailed
  magic-link confirmation page (audit P0-9's GET/POST-split surface — the
  last M5-era screen) renders the material system in miniature: paper
  background, surface card with hairline rule, serif display heading, clay
  primary action, the bower arc as its one inline motif. Its page CSP stays
  `default-src 'none'` and gains exactly one directive — `font-src 'self'`
  — because the serif display face is **guaranteed**, not assumed: the same
  committed Newsreader Variable subsets the web app self-hosts
  (`apps/web/public/fonts`) ship with the API (`apps/api/public/fonts`,
  copied into `dist` by the build) and are served from `/fonts` — mounted
  before the service-wide `private, no-store` middleware, since they are
  public, static, user-independent bytes (the one cacheable thing on this
  service). The system-serif stack remains the fallback while the font
  loads; on a machine with no serif fonts installed (the Nix dev shell has
  none) the page still renders in Newsreader.

### 3.8 Implementation notes (character pass P6-4, 2026-12-28)

Key moments A (HANDOFF §5B): auth correspondence, the bower as a cabinet
of curiosities, the private glyph, illustrated quiet states.

- **Auth as correspondence:** the `AuthShell` letter card becomes the
  letter it is — a letterhead row (`BowerbirdMark` left, new `Postmark`
  right) on `paper-fold` creases (two 1px ink-alpha lines at ⅓ and ⅔,
  built CSS only). `check-email` carries the new `WaxSeal` (beaded rim +
  check, olive) beside "sealed and on its way" (`checkEmail.sealedNote`
  ×3) — no clocks, no countdown, no fake expiry anywhere.
- **Bower as cabinet of curiosities:** `specimen-card` (archival mat —
  card hairline + a second inset hairline) on `SectionCard` and the photos
  section; `field-tag` (punch-hole serif tags) on every dealbreaker topic
  label + legend (`Field` gains an additive `labelClassName`);
  `specimen-mount` (tinted panel) under the declared values with a
  `PressedLeaf` beside the title; `photo-mat` (panel mount + photo-corner
  ticks) around each print. All `#bower-*` ids, accessible names and the
  zero-completion-metric rule preserved.
- **Private bower glyph:** `components/bower/BowerGlyph` — a
  deterministic emblem drawn from the member's own declared values +
  languages (one botanical element per declared item in a ring; FNV-1a
  hash picks variant + tilt; the set is sorted so order never matters;
  nothing declared draws nothing). Rendered on the member's own bower page
  only (`figure` + `bower.glyphCaption` ×3) — personal only, never in
  `CandidateFacts` or any other member's surface, never compared or
  scored. Unit tests cover determinism/order-independence/counts.
- **Illustrated quiet states:** the family grows by `Postmark` + `WaxSeal`
  (budget note: ~13KB ceiling in the motifs contract test). The 404 —
  both `NotFoundPage` and the root `ErrorBoundary`'s 404 branch — gets a
  perched bird + twig divider; a generic boundary error a quiet sprig;
  `magic-link-error` a folded note. `EmptyState` takes an optional
  `motif`: the conversation list brings a folded note, the introductions'
  composed empty day a perched bird.

### 3.9 Implementation notes (character pass P6-5, 2026-12-28)

Key moments B (HANDOFF §5B): letter conversations, closing the notebook.

- **The thread as correspondence:** messages group into per-day
  `<section aria-label={date}>` regions (grouped by `Date.toDateString()`,
  so the grouping is locale-independent), each headed by the localized
  date in italic serif flanked by hairline rules — the letter's dateline.
  The thread's opening line reads like a letter's first line
  (`font-serif italic`); later messages stay ordinary text. The composer
  is a note: a surface panel with the `FoldedNote` motif beside its
  label, textarea on paper (`resize-none`). Protocol untouched: 10 s
  polling only, no read receipts/presence/typing indicators.
- **Closing the notebook:** when `outgoingInterestUsed`, Today shows an
  aside — `NotebookVignette` + `introductions.dayClosed` (×3) above the
  matches — a deliberate end-of-day page with no "come back tomorrow",
  no streak, no nagging. One-yes/day and bilateral opt-in unchanged.

### 3.10 Implementation notes (character pass P6-6, 2026-12-28)

The invitation card (HANDOFF §5B).

- The freshly created code renders as a **physical invitation**:
  `specimen-card` on clay-soft, the `Key` motif beside the one-time
  caption, and the code on a **perforated tear-off strip** (dashed rule)
  — the stub of a real invitation. Shown once; single-use, expiring and
  unlogged behaviour and the API are untouched.
- **Copy-as-text:** two hand-over controls — the formatted code alone, or
  a localized invitation sentence (`account.inviteText` +
  `inviteCopyAll`/`inviteCopiedAll`, ×3) that carries the code and the
  localized expiry, ready to paste into any message. Clipboard failure
  degrades silently: the text stays visible for manual selection.
- **QR skipped** (TODO.md P6-6): a dependency-free QR encoder was out of
  scope for an unattended pass, and approval was unavailable. Never an
  external QR service.

### 3.11 Implementation notes (character pass P6-7, 2026-12-28)

Reading comfort (HANDOFF §5B) — **client-only by decision**: the
preference is stored in `localStorage` (`bowerbird.reading-comfort`),
applied as `data-large-text`/`data-calm-motion` attributes on `<html>`
(no inline styles — CSP), and is never sent to the server or tied to the
account. No analytics touch it.

- `lib/reading-comfort.ts`: load (falls back to the OS
  `prefers-reduced-motion` setting when nothing is saved; corrupt values
  fall back too), save (best effort — private mode never throws) and
  apply helpers. `initReadingComfort()` runs at root module scope — the
  client-only SPA applies the preference before the first render, so
  there is no flash of the un-comforted layout.
- CSS: `html[data-large-text="true"] { font-size: 112.5% }` scales the
  rem type scale; `html[data-calm-motion="true"]` mirrors the OS
  reduced-motion rule on request. The always-on media query stays the
  floor.
- Controls: a *Reading comfort* section on the account page (two
  checkboxes, the NotificationSettings pattern) — toggles persist as
  they are flipped, with a quiet `role="status"` confirmation.

### 3.12 Implementation notes (character pass P6-8, 2026-12-28)

Quiet hours (HANDOFF §5B) — a courtesy delivery window, never a delay
lever on security.

- **Preference:** `notification_preferences.quiet_hours_enabled`
  (migration 0006, default **off**), carried through contracts
  (`notificationPreferencesSchema` + `defaultNotificationPreferences`)
  and the GDPR export. The window itself is a fixed policy — 22:00–08:00
  Europe/Brussels (the national beta's zone) — not a member-configurable
  range: one honest promise, no configuration surface to get wrong.
- **Scope is structural:** only the two opt-in courtesy events
  (`newMatch`/`newMessage`, email + push) consult
  `isInQuietHours()` (pure, DST-correct via the Intl zone rule,
  unit-tested). The held notification rides a pg-boss one-shot
  (`send` with `startAfter` = the next 08:00 Brussels — `schedule()` is
  cron-only in pg-boss 12) on `notifications.deliver`; the handler
  re-checks opt-in and the flag at delivery time, and moves a still-open
  window's hold to its end. With the job runner disabled a held courtesy
  is dropped — dropping a courtesy is acceptable; the drop is logged.
- **The bypass:** magic links, passkey notices and every other
  auth/security email never touch the window — `notification-queue.ts`
  exists only for the two courtesy kinds, and the conversations
  integration suite proves the magic link is captured immediately with
  quiet hours on.
- **UI:** a third checkbox on the notification card (same opt-in
  pattern), whose copy states the window *and* what it never holds
  (`notifications.quietHours`/`quietHoursDesc` ×3). No engagement
  optimisation anywhere — this only ever *delays less*, never nags.

### 3.13 Phase 6 — polish & proof (2026-12-28, closes the pass)

The §7 Phase 6 checklist, completed:

- **Empty states** — illustrated and kind (P6-4): folded note in the
  conversation list, perched bird in a composed empty day, the 404's
  perched bird + twig, quiet sprigs on boundary errors; tests assert the
  motifs render decoratively.
- **nl/fr/en overflow** — every new surface uses wrapping block type
  (no fixed-width copy containers); the longest additions (fr
  `notifications.quietHoursDesc`, `introductions.dayClosed`,
  `readingComfort.intro`) render inside the browser suite's axe/layout
  runs on `/nl` pages and the account page.
- **Reduced motion** — every character-pass treatment is motion-free by
  construction (tokens + hairlines, no transitions added); the global
  `prefers-reduced-motion` rule stays the floor, and P6-7's calm-motion
  preference mirrors it on request.
- **Dark Reader** — all new colour is tokenised ink-alpha or existing
  soft tints (no light-only hardcodes); `color-scheme: light` + the
  paper palette unchanged.
- **CSP/PWA invariants** — no inline styles or external requests added
  anywhere in the pass; the CSP generator hashes whatever inline
  bootstrap the build ships; the manifest (theme `#9c4221`, background
  `#fbf8f2`, 3 icons incl. maskable) is untouched and asserted by the
  browser suite.
- **Gates at the final commit:** contracts 112 unit; API 226 unit + 123
  integration + 3 e2e; web 196 unit; i18n parity 617×3; lint/typecheck/
  build green on all packages; browser e2e 35/35 (headless chromium
  backend in the dev shell — geckodriver remains the CI default —
  incl. the production CSP proof and axe on 15 pages).
- **Screenshot tour** regenerated from the real build: 25 shots +
  `manifest.json` (chromium backend, CDP screenshots), README status
  line corrected (no longer "M5 — Trust").

### 3.14 Implementation notes (resting mode, 2026-12-28)

IDEAS.MD idea 6, approved by the human the same day: a member-chosen
pause on daily introductions — "leaving is as designed as arriving".

- **One timestamp, never a metric** — `users.resting_until`; a rest is a
  state, not a streak. No duration counters, no rest history, no "days
  rested" anywhere (spec §2.2). Fixed periods only (1w/1m/3m — no
  arbitrary dates, no countdown on any surface).
- **Symmetric silence, one filter** — the daily-sets generator drops
  resting members from the pool in both directions: neither scheduled
  for a set nor introduced to anyone. No badge, no "last seen" hint.
  Matches, conversations and pending interests from before the rest are
  untouched — resting never hides an existing relationship.
- **The calm line** — Today shows one quiet line (a sprig motif, no
  empty-day nag, no "come back tomorrow") while the member rests and
  nothing is scheduled; a set generated before the rest still renders —
  what was shown stays shown.
- **Always reversible** — the account card offers three fixed periods
  and, while resting, exactly one way back ("I'm back" — resume clears
  the marker). An expired marker reads as not resting; `null` on the
  wire, never a stale date.
- **The export carries the marker** — `account.restingUntil` (GDPR
  Art. 15), and nothing else about the rest.

### 3.15 The open door (2026-12-28, same day — resting mode extended)

Two product decisions extending §3.14, both in the spirit of "leaving is
as designed as arriving":

- **The open-ended pause** — a fourth option, "no end date": a rest with
  no end date at all, resumed only by the member (`resting_indefinitely`;
  on the wire an indefinite rest is `{ resting: true, restingUntil:
  null }` — never a fake date). Choosing it surfaces **one calm question,
  at that moment and nowhere else**: keep the pause, or delete the account
  instead? — because an indefinite rest is often a departure in disguise,
  and a zombie account is not a kind answer. The question is dismissible
  and never repeats: no pressure toward leaving, symmetric to the
  no-pressure-while-resting rule.
- **The optional exit question** — the erasure confirmation carries "why
  are you leaving?": a closed set of reasons (found someone, not looking
  anymore, privacy concerns, too quiet, too much noise, something else),
  multi-select, skippable, **stored anonymously** — reason + day, no
  member column exists, so anonymity is structural. No free text: an
  answer can never carry sensitive content. Feedback never blocks or
  delays erasure; a skipped question stores nothing; a failed feedback
  post is ignored.

## 4. Shells & navigation

Route files and URL structure do not change; shells wrap existing routes.

- **Public shell** — slim header: serif wordmark left; Funding, Safety,
  Guidelines, Transparency + language switcher right; collapses to a simple
  disclosure menu under `md`. Footer = existing `PublicFooter` restyled. Used
  by landing, join, invite, check-email, magic-link-error, public pages.
- **Member shell** (signed in) — header: wordmark → *Today* (introductions),
  *Conversations*, *Your bower*; overflow/secondary *Account* and *Safety &
  support*. Mobile: compact top bar + bottom nav with the three primary items.
  No notification bell, no counters, no avatar presence dots. Skip link first.
- **Auth shell** — centred "letter" card (surface + rule, wordmark, one clear
  action) used by invite/join/check-email/magic-link-error.
- **Admin shell** — dense header/breadcrumb, same tokens, utility typography.

**Implementation notes (Phase 2, 2026-12-27):** shells live in
`app/components/shell/` and wrap pages from inside the page component
(the member shells sit inside `RequireSession`'s children, so a
signed-out visitor never sees member nav while the session resolves).
Resolutions of §4 ambiguities:

- The public shell renders the header only; **footers stay page-owned**
  (every public page renders `PublicFooter` inside its `<main>`), so a
  page keeps exactly one footer wherever it is rendered from.
- `PublicFooter` carries **no language switcher**: the header is its one
  canonical home. A second same-named `Kies je taal` `<nav>` in the footer
  made two indistinguishable navigation landmarks on every public page
  (axe `landmark-unique`, moderate — the committed e2e gate only blocks
  serious/critical, so this stayed latent until the browser suite ran on
  this machine and the full violation list was inspected).
- The mobile menu is a native `<details>` disclosure — no JS state,
  keyboard- and AT-accessible by construction.
- The member shell adds a quiet trust footer (Safety, Guidelines,
  Transparency) so the public promises stay one click from every member
  page; the mobile bottom nav carries the three primary items, active
  marked with `aria-current` + clay rule + weight (never colour alone).
- The auth shell owns `<main id="main">` and the letter card (surface +
  rule + the one soft shadow, sprig motif); the public header stays so
  the trust pages and language switcher remain one click away.
- Shell nav labels duplicate page titles by design; four unit-test
  assertions that used plain-text queries for page titles were
  deliberately tightened to heading-scoped ones (design.md §6 allows
  deliberate test updates; nothing was weakened).

## 5. Page plans

- **Landing** (`/:lang`) — desktop two-column hero: copy + two door cards left,
  botanical/bower motif composition right; single column mobile. Doors become
  distinct cards with one-line expectations ("I have an invite code" / "I'm
  already a member"). Interest form sits below a rule as a quieter path, the
  "no queue number" promise as a small notice. Signed-in state becomes a quiet
  welcome card linking to Today.
- **Account** — calm dashboard: identity line (member status as plain text, no
  pill), 2×2 grid of action cards (*Your bower*, *Today's introductions*,
  *Conversations*, *Your data*), then secondary carded sections for Passkeys,
  Invites, Notifications, Trust & safety, Data export/erasure.

  **Implementation notes (Phase 4, 2026-12-27):** the four doors are quiet
  `ActionCard`s (title + one line + one link) in a `sm:grid-cols-2` grid; the
  data door anchors to `#data-heading` (new key `account.dataCta` ×3). The
  identity line is plain text (role in clay, email, locale) — never a pill.
  All five account section components restyled onto the tokens (emerald
  invite panel → clay-soft; destructive variant for the erase confirm).
- **Bower** — signature editor. Desktop: sticky section index (Identity,
  Looking for, Story, Photos, Dealbreakers, Values & pace) left, active section
  card in an editor column right; mobile: stacked cards. Inline "Saved" state
  (olive check, fades) — no toasts. Photo grid with 3:4 thumbnails and the
  EXIF-stripping caption. Chips selected with olive-soft + checkmark. No
  completion metric, ever.

  **Implementation notes (Phase 4, 2026-12-27):** cards carry anchor ids
  (`bower-identity` … `bower-questionnaire`) linked from a sticky
  `lg`-only section index (new key `bower.sectionIndex` ×3); `SectionCard`
  takes an `id` prop. The Saved state is an olive `CheckMark` + text inside
  the card footer (`role="status"`, no toast). ChipGroup now renders the
  shared `ui/Chip` (olive-soft + checkmark + `aria-pressed`, ≥44px targets);
  the cap still disables unselected chips. Photo thumbs are `aspect-3/4`.
  All `#bower-*` control ids, chip texts and the section-save mechanics the
  e2e driver relies on (exact-text buttons inside `closest('section')`) are
  preserved.
- **Introductions** — cards with 4:5 portrait, name/city/birth year/pronouns,
  story excerpt, *why* bullets in a panel with a small motif, one primary
  "Yes" action, Safety & report as a quiet disclosure. Composed empty state
  for an empty day. No hiding/dimming beyond the one-yes rule.

  **Implementation notes (Phase 4, 2026-12-27):** the portrait is a 4:5
  thumb (`aspect-4/5`, privacy-floor CandidateFacts unchanged in content);
  the why bullets sit in a `bg-panel` card with a sprig motif and an
  eyebrow (new key `introductions.whyTitle` ×3 — the panel only renders
  when there are bullets). Statuses are `Notice`s (matched → success,
  closed/pending/interest-used → info); the empty day is an `EmptyState`;
  matched entries are olive-soft panels. SafetyMenu is a quiet tinted
  disclosure; the block confirm uses the destructive variant. "No %" and
  the settled-UI e2e checks still hold.
- **Conversations** — list items with name, snippet, neutral state label.
  Thread: desktop two-column (match context card left; messages + composer
  right), mobile single column with sticky composer. Own/match bubbles in
  paper/clay-soft and olive-soft tints; quiet timestamps. Neutral close under a
  secondary "End conversation" disclosure with a confirmation `Dialog`.

  **Implementation notes (Phase 5, 2026-12-27):** list rows keep the
  privacy-floor `CandidateFacts` (no names/snapshots exist in the contract —
  the "name, snippet" sketch predates the privacy floor); the lifecycle
  label is a neutral panel chip. The thread is two columns at `lg` (sticky
  match-context card left; messages + composer right), the composer sticks
  above the mobile bottom nav; own bubbles are clay-soft, match bubbles
  surface, timestamps `text-xs text-ink-muted`. The close confirmation is
  the focus-trapped `Dialog` (secondary trigger, explicit confirm button —
  the e2e/unit flows click through it unchanged); empty lists are
  `EmptyState`s.
- **Public pages** — `Prose` layout with desktop TOC sidebar, stat cards (as
  funding sketches today), anti-pattern list as an olive checklist mark
  instead of `×`, responsive horizontally scrollable transparency tables.

  **Implementation notes (Phase 3, 2026-12-27):** the shared layout is
  `app/components/public/PublicPage.tsx` (Prose-width article + sticky
  "On this page" TOC sidebar at `lg`, default `PublicFooter`), and the
  checklist mark is `app/components/ui/CheckMark.tsx` (olive SVG,
  aria-hidden). Funding/safety/guidelines/transparency all render through
  it; every section id and copy key is preserved. The funding anti-pattern
  list marks with the olive CheckMark instead of `✕`/`✓` glyphs. The
  transparency actions/gender breakdowns are real two-column tables
  (`scope="row"` labels) inside focusable (`tabIndex=0`, `role=region`,
  named after their heading) `overflow-x-auto` wrappers; volume figures
  stay stat cards. Two unit assertions ("Enkel contactpunt",
  "Point de contact unique") were deliberately tightened to
  heading-scoped queries — the new TOC carries the section titles too
  (design.md §6; nothing weakened). New key `publicPage.onThisPage` ×3.

  **Implementation notes (character pass P6-3, 2026-12-28):** the
  illustrated "How introductions work" page (`/:lang/how-it-works`) follows
  the same `PublicPage` layout: four field-notebook steps (motif + serif
  numeral + plain language, double-hairline separators) and the public
  promises as four quiet illustrated cards (the §7 anti-patterns — no
  metrics, no urgency, no dark patterns). It is linked from the landing
  header and every public footer. Routes are registered explicitly in
  `app/routes.ts`: an unregistered route file compiles and unit-tests fine
  yet silently 404s in the built SPA — a unit guard
  (`test/routes-registration.test.ts`) now fails if a route file is
  unregistered.
- **Auth flows** — letter card, minimal copy, one action, quiet footer note.
- **Admin** — dense table layout, filter bar, detail panel/drawer; same tokens.

  **Implementation notes (Phase 5, 2026-12-27):** the queue keeps its
  per-report list rows (the moderation-ui tests anchor on `closest("li")`
  and the action form lives inside each row), restyled as a dense utility
  surface: hairline `rule` cards, `text-small`, mono member ids, panel
  tint for report details, tokened selects/textareas, wider `max-w-3xl`
  column. The filter bar / detail drawer from the sketch are deferred —
  the queue is small and every action stays visible; recorded here so the
  deviation is deliberate, not drift.

## 6. Constraints to design against

- **Spec §2 / §7**: no progress bars, streaks, counters, badges, ranking,
  urgency timers, "who viewed you", carousels, infinite scroll, read receipts
  or online status. Empty/quiet states feel intentional, not broken.
- **i18n**: nl/fr/en expand ~30%; no fixed heights on buttons/labels; test the
  longest French and Dutch strings; never bake text into SVG; all new copy
  added to all three locale files (`pnpm i18n:check`).
- **Accessibility (WCAG 2.2 AA / axe gate)**: visible focus ring on every
  interactive element, 4.5:1 text contrast (values in §3.1 verified), 44px
  touch targets, semantic landmarks (`header/nav/main/footer`), skip link,
  correct heading order, focus-trapped dialogs, colour never the sole signal.
- **CSP / PWA**: no inline styles, no external requests (no Google Fonts), no
  runtime caching; fonts and SVGs are build assets precached by the service
  worker. Existing CSP proof test must still pass.
- **Dark Reader friendliness** (no dark mode shipped): semantic hex tokens;
  no pure `#fff`/`#000`; `<meta name="color-scheme" content="light">`; SVG
  motifs use `currentColor` (no hard-coded fills); no text inside images;
  avoid heavy `opacity` hacks on text; no large background-image text panels.
  Manual check with Dark Reader in Firefox before sign-off.
- **Tests**: route paths, copy keys and accessible roles/names referenced by
  the browser e2e/axe suites are preserved or updated deliberately; the 25
  screenshot-tour PNGs and `docs/screenshots/manifest.json` are regenerated.

## 7. Implementation phases

1. **Foundations** — tokens, Newsreader self-hosting, SVG motifs, primitives,
   skip link/focus styles, `PageHeader`/`Prose`.
2. **Shells** — public/member/auth/admin shells wired into routes.
3. **Public surface** — landing, auth pages, funding/safety/guidelines/
   transparency.
4. **Core member flow** — account dashboard, bower editor with section nav,
   introductions cards.
5. **Conversations + admin** — list/thread layout, neutral-close dialog,
   moderation table.
6. **Polish & proof** — empty states, nl/fr/en overflow pass, reduced motion,
   Dark Reader check, `pnpm lint/typecheck/test/i18n:check`, browser e2e + axe,
   regenerate screenshot tour and update README screenshots.
