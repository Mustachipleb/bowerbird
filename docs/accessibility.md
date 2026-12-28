# Accessibility — WCAG 2.2 AA checklist (M6 — TODO P4-6)

Honest status of Bowerbird against **WCAG 2.2 Level AA**. Two kinds of
evidence, kept apart on purpose:

- **Verified (automated):** axe scans in CI and locally — zero
  serious/critical violations on 15 pages in the browser suite
  (`apps/e2e/tests/e2e.test.mjs`) and axe-clean component renders in the
  web unit suite (landing, funding, safety, guidelines, …). axe covers
  roughly half of WCAG's success criteria; everything else is marked
  **manual** below.
- **Not claimed:** a full AA conformance claim requires manual audit
  (screen readers, keyboard-only runs, zoom/reflow at 400%) and legal
  review where applicable. This checklist tracks the work; it does not
  declare conformance. **[HUMAN]** sign-off when the manual pass happens.

The product's posture helps by construction: no infinite feed, no
timers/urgency, no autoplaying media, no flashing content, forms are
single-purpose, and the visual language is plain (system fonts, stone
palette, one accent).

---

## 1. Perceivable

| SC | Status | Evidence / notes |
| --- | --- | --- |
| 1.1.1 Non-text content | verified (partly) | axe image-alt/aria rules pass on all 15 pages; icons are decorative (`aria-hidden`) or labelled; the only non-text content is photos (member photos always carry context around them — caption/alt text for photos is a **manual** item). |
| 1.2.x Media alternatives | n/a | The product has no audio/video media (no autoplay, ever). |
| 1.3.1 Info & relationships | verified | axe heading-order/landmark rules pass; pages use semantic headings (`h1` per page, sections), landmarks (`nav`, `main`), lists; the bower questionnaire is labelled fieldsets. |
| 1.3.4 Orientation / 1.3.5 Identify input purpose | manual (likely) | Mobile-first layout works in both orientations; inputs have labels (axe label rules pass); `autocomplete` on email/code fields — confirm the full set in the manual pass. |
| 1.4.1 Use of colour | verified (partly) | Meaning is never colour-only: status text accompanies colour (e.g. interest states carry text). axe colour-contrast passes. |
| 1.4.3 Contrast (minimum) | verified | axe `color-contrast` rule: zero violations on all 15 pages (AA 4.5:1 body / 3:1 large text enforced by the palette). |
| 1.4.4 Resize text | manual (likely) | Relative units + responsive layout; confirm 200% zoom in the manual pass. |
| 1.4.10 Reflow / 1.4.11 Non-text contrast / 1.4.12 Text spacing | manual | Single-column mobile-first layout should reflow at 320px; **new in 2.2** — verify in the manual pass. |
| 1.4.13 Content on hover/focus | n/a | No hover/focus-triggered content beyond standard links/buttons. |

## 2. Operable

| SC | Status | Evidence / notes |
| --- | --- | --- |
| 2.1.1 Keyboard | verified (partly) | The identity flow (join → invite → magic link → account) is fully form-based and exercised headlessly; focus order follows DOM order (no positive tabindex anywhere — verified by grep). Full keyboard-only pass: **manual**. |
| 2.1.2 No keyboard trap | verified (partly) | No custom modal implementations that trap focus (the report/safety UI is inline sections, not dialogs); confirm in the manual pass. |
| 2.2.1 Timing adjustable | n/a | No timeouts, sessions don't auto-expire mid-action (session TTL is days, re-auth via magic link). |
| 2.2.2 Pause/stop/hide | n/a | No moving/blinking/auto-updating content (polling refreshes data in place; no animation loops). |
| 2.3.1 Three flashes | n/a | No flashing content. |
| 2.4.1 Bypass blocks | verified (partly) | axe landmark rules pass; a skip-link is a **manual** improvement candidate. |
| 2.4.2 Page titled | verified | Localized `document.title` + meta description per locale (`$lang.tsx`, audit F3). |
| 2.4.3 Focus order | manual | DOM order = visual order in the current layouts; verify in the manual pass. |
| 2.4.4 Link purpose | verified | axe link-name rules pass; links have descriptive text (footer links, CTA buttons). |
| 2.4.6 Headings & labels | verified | axe heading-order/label rules pass on all pages. |
| 2.4.7 Focus visible | manual (likely) | Browser default focus ring + Tailwind focus styles on interactive elements; verify contrast/visibility in the manual pass. |
| 2.4.11 Focus not obscured (**2.2 new**) | manual | Sticky/overlay elements: confirm nothing obscures the focused element (footer is static; no sticky headers currently). |
| 2.5.1 Pointer gestures / 2.5.2 Pointer cancellation | manual (likely) | All interactions are click/tap or keyboard — no drag/swipe/gestures in the product. |
| 2.5.3 Label in name (**2.2 new**) | manual (likely) | axe label rules pass; spot-check button labels match visible text. |
| 2.5.4 Motion actuation / 2.5.5 Dragging / 2.5.6 Concurrent input / 2.5.7 Dragging alternatives / 2.5.8 Target size (**2.2 new**) | manual | No motion actuation or dragging; **2.5.8 target size (24×24px min)** — spot-check buttons/links in the manual pass (mobile tap targets are generous by design, but verify). |

## 3. Understandable

| SC | Status | Evidence / notes |
| --- | --- | --- |
| 3.1.1 Language of page | verified | `<html lang>` defaults to nl and is kept in sync with the active locale (`root.tsx` + `$lang.tsx`). |
| 3.1.2 Language of parts | manual (likely) | UI strings are fully translated (nl/fr/en, parity-checked); mixed-language content only via member-generated text (unavoidable, not a conformance issue). |
| 3.2.1 Focus on input / 3.2.2 On input | verified (partly) | No auto-submit-on-change forms; navigation requires an explicit action. |
| 3.2.3 Consistent navigation / 3.2.4 Consistent identification | verified (partly) | Shared `PublicFooter` + consistent nav across pages; confirm in the manual pass. |
| 3.2.6 Consistent help (**2.2 new**) | manual | Help/support is consistently linked (`/safety`, footer); confirm in the manual pass. |
| 3.3.1 Error identification | verified | axe aria rules pass; errors are rendered as text with the offending field labelled (magic-link error page names the problem; form errors inline). |
| 3.3.2 Labels or instructions | verified | Forms have visible labels + helper text (axe label rules pass). |
| 3.3.3 Error suggestion | manual (likely) | Error messages suggest the fix (e.g. "check the code, codes are 16 characters"); verify wording in the manual pass. |
| 3.3.4 Error prevention / 3.3.6 Error prevention — all | n/a/verified | Legal/financial/ data-loss flows: none exist (no payments, no destructive bulk actions without confirmation). |
| 3.3.7 Redundant entry (**2.2 new**) | verified | The identity flow asks each piece of data once (invite code → email → magic link); no re-entry of the same data across steps. |
| 3.3.8 Accessible authentication (**2.2 new**) | verified (partly) | No cognitive-function test, no puzzle; magic link = single link click; passkeys optional; the 18+ attestation is a simple checkbox, not a memory test. |
| 3.3.9 Accessible authentication | n/a | Same as above. |

## 4. Robust

| SC | Status | Evidence / notes |
| --- | --- | --- |
| 4.1.1 Parsing | verified | axe aria rules pass; valid HTML5 (React output). |
| 4.1.2 Name, role, value | verified | axe aria rules pass on all 15 pages + component tests; interactive elements are native `<button>`/`<a>`/`<input>` (no ARIA role misuse). |
| 4.1.3 Status messages | manual (likely) | Loading states ("Laden…") are plain text; the suite waits for them to settle — consider `aria-live` for async updates in the manual pass. |

---

## Automated coverage (what CI proves)

- **Browser suite** (`pnpm test:e2e`, real app — headless chromium over
  chromedriver in the Nix dev shell, Firefox over geckodriver on CI;
  `E2E_BROWSER` selects): axe zero serious/critical violations on **15
  pages** — landing `/nl` `/fr` `/en`, join, invite, check-email,
  magic-link-error, account, bower (`/nl` + `/fr`), introductions,
  conversations, **funding, safety, guidelines**. Serious/critical =
  blocking; minor/moderate violations are logged in the run output and
  tracked here as manual items.
- **Web unit suite** (vitest + axe on rendered components): landing,
  funding, safety, guidelines, and the interactive flows' components
  (including the notification card with its quiet-hours row and the
  character-pass surfaces: auth correspondence, bower specimens, the
  invitation card, reading comfort, letter conversations).

## Manual pass — outstanding items (the honest list)

1. Keyboard-only run of every flow (tab order, focus visibility, no traps).
2. Screen-reader pass (NVDA/VoiceOver): headings, landmarks, form errors,
   status messages (`aria-live` candidates).
3. 200% zoom + 320px reflow (1.4.4 / 1.4.10 / 1.4.12).
4. Target size spot-check (2.5.8) and label-in-name (2.5.3).
5. Photo alt/caption text policy (1.1.1) — members upload photos; decide
   whether captions are required (product decision, affects 1.1.1).
6. Skip-link (2.4.1) improvement candidate.
7. **[HUMAN]** Full WCAG 2.2 AA conformance audit + sign-off when the
   product is member-facing at scale.

Rule of thumb this project follows: **no dark patterns is also an
accessibility posture** — no urgency timers, no infinite scroll, no
gamified pressure, no autoplay. The remaining work is the manual pass
above, not structural.