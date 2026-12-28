# IDEAS — concrete follow-ons after the character pass (P6)

Written 2026-12-28 at the end of the P6 pass on `feat/character-pass`
(all gates green: contracts 112, API 226 unit + 123 integration + 3 e2e,
web 196, i18n 617×3, browser e2e 35/35). Six ideas, smallest first,
each scoped so it can be picked up as one focused task. Items marked
⚑ need a human decision first — the pass never prompted for one, so
they are proposals, not permissions.

---

## 1. Bundle-budget gate for the client build

**What:** extend the motifs' budget-test pattern (`test/motifs.test.tsx`
caps the SVG family at 13KB) to the whole client bundle: a vitest (or CI
step) that measures `apps/web/build/client/assets/*.js` + `*.css` and
fails above a committed ceiling, with the current size recorded in the
test. The character pass added copy, motifs and CSS — a regression guard
keeps that from creeping silently.

**Why:** the design contract ("compact bundle", hand-authored motifs, no
external requests) currently has no numeric enforcement beyond the motif
family.

**Acceptance:** budget test committed with the real current numbers; CI
red on a deliberate +50KB regression; the ceiling is documented in
`docs/design.md` §3.

**Effort:** small (a day). **PoC-able now:** yes — pure measurement.

---

## 2. Share sheet for the invitation card (Web Share API)

**What:** a third hand-over control on the P6-6 invitation card:
`navigator.share` with the copy-as-text invitation (title = the app
name, text = `account.inviteText`), shown only when `navigator.share`
exists (feature-detected, never polyfilled, never a fallback nag). The
code still shows once; nothing is sent anywhere the member doesn't point
it (the OS share sheet decides the destination — same promise as
copy-as-text, one tap fewer).

**Why:** the invitation is the product's front door; handing it over
should be as easy as the platform allows, with zero new requests
(CSP-safe: sharing is user-initiated, same-origin text only).

**Acceptance:** feature-detected control + axe-clean label; nl/fr/en
copy ×3; unit test with a stubbed `navigator.share`; no new requests in
the browser suite.

**Effort:** small (a day). **PoC-able now:** yes.

---

## 3. Forced-colors / high-contrast verification pass

**What:** the accessibility manual list already owns zoom/reflow; the
other OS-level comfort mode is unverified: render the 15 browser-suite
pages under emulated `forced-colors: active` (CDP
`Emulation.setEmulatedMedia`, reachable over the chromedriver backend's
debugger port) and under `prefers-contrast: more`, screenshot + axe,
and fix whatever the paper/ink palette breaks (hairlines on `--color-rule`
are the likely casualty — forced colors replaces backgrounds/borders).
Document the result in `docs/accessibility.md`.

**Why:** Windows High Contrast / Dark Reader users are exactly the
audience the tokenised ink-alpha palette was built for — prove it rather
than assume it.

**Acceptance:** automated emulated-media shots in the tour or suite;
zero new serious/critical axe violations under forced colors (or a
documented, justified exception list); `docs/accessibility.md` updated.

**Effort:** medium (2–3 days). **PoC-able now:** yes — CDP is already
wired for screenshots.

---

## 4. Scripted keyboard-only tour of the core flows

**What:** close accessibility.md manual items 1 (keyboard-only run) and
part of 4 (label-in-name) with automation: a WebDriver key-driven tour
(join → magic-link → account → bower section save → introductions →
conversation send) that walks Tab/Shift+Tab, asserts after every stop
that `document.activeElement` is the expected control and that a visible
focus indicator is computed (`:focus-visible` outline via CDP
getComputedStyle), and that no focus trap exists (Escape closes the
close-conversation Dialog and returns focus). Reuses the chromium
backend wiring from P6-9.

**Why:** "no dark patterns is also an accessibility posture" — the
focus story is the part of WCAG that automates best and is easiest to
regress silently.

**Acceptance:** a committed suite section covering the five flows with
per-stop assertions; failures print the focus chain; accessibility.md
moves items 1/4 from "outstanding" to "verified (automated), manual
spot-check remains".

**Effort:** medium (2–3 days). **PoC-able now:** yes.

---

## 5. ⚑ Dependency-free QR encoder for the invitation card (P6-6 follow-on)

**What:** the P6-6 QR was skipped because a dependency-free encoder was
out of scope unattended (decision recorded in TODO.md). The follow-on:
hand-author a QR model-2 encoder (byte mode, EC level M — the code is
16 chars + separators, well inside one version) with **no dependency**,
verified against the QR spec's reference matrices rather than a scanner,
rendered as inline SVG (`currentColor`, `aria-hidden`, the code still
shown once and expirable). ⚑ **Needs human sign-off first** — HANDOFF
§7 says ask before any new UI/QR surface, even dependency-free.

**Why:** it closes the one documented deviation of the pass, and a
hand-authored encoder keeps the "no external requests, no third-party
assets" invariant absolute.

**Acceptance:** encoder unit-tested against published test vectors
(determinism + known matrices); the invitation card shows the QR only
when the member opts in (or always — product call); axe green; no new
requests; the TODO.md P6-6 deviation note updated or removed.

**Effort:** medium (3–4 days; the vector verification is the bulk).
**PoC-able now:** yes, on a branch — but do not merge before sign-off.

---

## 6. ✓ Resting mode — quietly pause introductions (approved 2026-12-28)

**Status:** approved by the human 2026-12-28 ("A resting mode sounds
necessary for the end product. Go ahead and implement.") and implemented
on `feat/resting-mode`: `users.resting_until` (one timestamp, never a
metric), `GET/PUT /api/me/resting` with fixed durations (1w/1m/3m — no
arbitrary dates, no countdown), the generator filters resting members out
in both directions (symmetric silence — matches, conversations and
pending interests untouched), an account card with three fixed periods
plus one calm way back, and a calm Today line (nl/fr/en). The GDPR export
carries the marker and nothing else about the rest.

Extended the same day (human product decisions): the **open-ended pause**
("no end date" — `resting_indefinitely`, resumed only by the member) whose
choice surfaces the one calm question — keep the pause, or delete the
account instead? — and the **optional anonymous exit question** at
erasure ("why are you leaving?": closed reason set, no member link, no
free text, never blocks erasure). See design.md §3.15.

**What:** the human deferred "resting mode" (2026-12-27) — the
follow-on would build it: a member control ("take a break") that hides
the daily introductions for a chosen stretch without touching the bower,
without streaks, without "you're missing out" copy, and without any
countdown. Mechanics sketch: a `resting_until` date on the member; the
daily-set generator skips resting viewers (their slot simply isn't
generated — no empty-state nag); Today shows one calm line while resting;
the control is reversible at any time. ⚑ **Needs human sign-off** — it
was explicitly deferred, and its copy tone deserves a human read.

**Why:** the anti-gamification posture is strongest when leaving is as
designed as arriving; today a member can only stop by erasing.

**Acceptance (if approved):** migration + contracts + generator skip +
account control + nl/fr/en copy; retention/DPIA docs note the new field;
no metrics anywhere (no "days rested").

**Effort:** medium (2–3 days). **PoC-able now:** not before sign-off.

---

## Deliberately not proposed

- Printable bower / printable manifesto (deferred 2026-12-27 — same
  reasoning as resting mode: human call, not an engineering gap).
- Seasonal field notes (skipped explicitly).
- Quiet-hours start/end customisation — the fixed 22:00–08:00 Brussels
  window is one honest promise; a configuration surface would need its
  own product decision first.