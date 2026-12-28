# Screenshot tour — the happy flows, verified

25 screenshots of the real product, captured by the agent itself, in a
scripted two-person scenario: **Anouk and Bram find each other**. Every shot
is guarded by a state assertion (DOM or API) and every PNG is byte-validated,
so the image collection is evidence, not decoration.

Run the tour yourself (never touches the dev database — see below):

```sh
pnpm --filter @bowerbird/e2e screenshots
```

## How the agent takes screenshots of its own website

The research question was: *can the agent see the website itself?* The model
cannot receive images, so "seeing" here means **programmatic verification** —
the discipline that makes these screenshots trustworthy:

1. **Assert before shooting.** Each shot runs a state assertion first — DOM
   text, input values, or API responses (e.g. `GET /api/me/introductions/today`
   showing `pendingInterest` set) — and polls until it passes, so a shot only
   ever documents a *settled, verified* state. An assertion that never passes
   fails the run with page diagnostics (URL, body length, h1).
2. **Validate the bytes.** Every PNG is parsed after capture: signature,
   IHDR dimensions (1280×757 in the current run — the 1280×900 window
   minus the headless chromium chrome; the manifest records whatever
   actually came out),
   and a size floor (a rendered page is never tiny). `manifest.json` records
   per shot: assertion, actor, URL, dimensions, bytes.
3. **The manifest is the proof.** `manifest.json` is regenerated every run;
   the table below is generated from it. All 25 PNGs of the current run have
   unique hashes — no stale or duplicate captures.

### The mechanism

- **Headless chromium over chromedriver** (`E2E_BROWSER=chromium`) — the
  flake dev shell ships a version-matched chromium + chromedriver pair.
  The firefox/geckodriver backend remains the default (CI's path); both
  share the W3C client and the same toolchain the committed browser suite
  uses (`apps/e2e/src/gecko.mjs`, `driver.mjs`, `stack.mjs`,
  `smtp-sink.mjs`). Playwright is deliberately not used: its downloaded
  browsers cannot run on NixOS (architecture §7).
- **Screenshots differ per backend.** geckodriver 0.36.0 answers the W3C
  `POST /session/:id/screenshot` with **405 and 200 on GET** (verified
  empirically) — `WebDriverSession.screenshot()` tries POST first and
  falls back to GET. chromedriver has **no screenshot command at all**, so
  on the chromium backend the browser is also started with
  `--remote-debugging-port` and the shot is captured over CDP
  (`Page.captureScreenshot`, via Node's built-in WebSocket — still
  dependency-free).
- **Two members = two driver processes.** Each WebDriver instance drives
  exactly one browser (one session, one cookie jar), so the tour starts two
  on ports 3299/3300 — Anouk and Bram are genuinely independent browsers.
- **A fresh throwaway database per run.** `bowerbird_tour` is dropped and
  recreated at the start of every tour (via `pg`, never `psql`), so the world
  contains exactly two members and each one's daily introduction set is
  exactly the other — the bilateral-opt-in match is **deterministic**, not
  scheduler luck. The dev database is never touched; the tour stack runs on
  its own ports (API 3223, web 3224, SMTP sink 3225) so it never collides
  with a concurrently running suite.
- **The full real stack**: built contracts/API/web, the production CSP
  (computed from the build by the e2e static server), migrations, and a real
  SMTP sink that captures the magic-link emails.

## Happy flows covered

- **Public surfaces** (signed out): landing, Funding & Promises, Safety &
  support, Community Guidelines — nl.
- **Joining**: invite redemption (code + email + 18+ attestation) →
  check-email → magic-link confirmation (email captured from the SMTP sink).
- **Member-to-member invites**: Anouk creates a single-use invite for Bram;
  the code is shown once.
- **The bower**: all six sections, four saved (identity, looking, story,
  photos) — each save verified through the API, not just the DOM.
- **Daily introductions**: one card each, the honest *why* bullet
  (same-city), the one-yes-per-day pending state with its expiry.
- **The match**: mutual yes → both sides see the match; the conversation
  opens with the shared-prompt opener.
- **Conversation**: message sent by Bram, received by Anouk, rendered in the
  thread with the "Je match" label.

## The scenario: Anouk & Bram

| | Anouk | Bram |
|---|---|---|
| Joined with | the genesis invite (seed) | Anouk's invite |
| Identity | woman, she/her, looking for men | man, he/him, looking for women |
| Looking | relationship, b. 1992, Antwerpen | relationship, b. 1990, Antwerpen |
| Story | "verzamelt vinyl en lange wandelingen" | "bouwt meubels en fietsert naar elk gesprek" |

The beats, in shot order:

1. **Anouk joins** (shots 05–08): genesis invite → magic link → account with
   the bower CTA and her invite budget.
2. **Anouk invites Bram** (shot 09): a single-use code, shown once.
3. **Anouk fills her bower** (shots 10–14): identity, looking, story, one
   photo (re-encoded to 1600px, EXIF stripped — verified on the served bytes).
4. **Bram joins with Anouk's invite** (shots 15–16): his own redemption and
   identity save.
5. **Anouk sees Bram** (shots 17–18): her daily set is exactly him, with the
   same-city why-bullet ("Jullie zitten beiden in Antwerpen"). She says yes —
   pending, with the honest expiry, no pressure and no reveal.
6. **Bram sees Anouk and says yes** (shots 19–22): the mutual yes is the
   match. Bram's thread opens with the shared-prompt opener; he sends a
   message.
7. **Anouk receives it** (shots 23–25): her side shows the match, her
   conversations list has one entry, and Bram's message is in the thread.

### Two honest footnotes

- **The invite-budget fixture.** The bank starts at 0 and accrues 2/month
  capped at 5 (spec §3.1) — so a day-one member genuinely cannot invite
  anyone yet; the create button is *correctly* disabled. The tour discovered
  this the hard way. Rather than change the product rule, the tour backdates
  Anouk's `created_at` by 40 days via SQL on the tour-dedicated database, so
  the member-to-member beat can run. The budget rules themselves are
  untouched and asserted where they appear (shot 08 shows "2 van de 5").
- **A product bug the tour caught** (fixed, 2026-12-27): after a mutual yes,
  the "Open gesprek" link on the introductions page never appeared, because
  `interestMutation.onSuccess` in `$lang.introductions.tsx` invalidated
  `introductions/today` and `matches` but not the `conversations` cache the
  link reads. One-line fix, consistent with the thread page's pattern; the
  web build is regenerated by the tour stack.

## The shots

From `manifest.json` (this run: 2026-12-27, database `bowerbird_tour`).
Emails and invite codes are per-run; the assertion column is what the tour
*verified* at capture time.

| # | File | Actor | Page | Verified state |
|---|------|-------|------|----------------|
| 01 | `01-landing-nl.png` | signed out | `/nl` | h1 = 'Een dating community zonder spelletjes' |
| 02 | `02-funding-nl.png` | signed out | `/nl/funding` | h1 = 'Financiering & beloften' |
| 03 | `03-safety-nl.png` | signed out | `/nl/safety` | h1 = 'Safety & support' |
| 04 | `04-guidelines-nl.png` | signed out | `/nl/guidelines` | h1 = 'Gedragsregels' |
| 05 | `05-invite-filled-anouk.png` | Anouk | `/nl/invite` | code + email filled, 18+ checked |
| 06 | `06-check-email.png` | Anouk | `/nl/check-email` | page shows 'Check je mailbox' |
| 07 | `07-magic-link-landing.png` | Anouk | magic link | confirmation page with its single confirm button |
| 08 | `08-account-anouk.png` | Anouk | `/nl/account` | 'Open je bower' + 'Jouw uitnodigingen' + '2 van de 5' |
| 09 | `09-invite-created.png` | Anouk | `/nl/account` | single-use code shown once (invite section scrolled into view) |
| 10 | `10-bower-top-anouk.png` | Anouk | `/nl/bower` | all six section headings rendered |
| 11 | `11-bower-identity-anouk.png` | Anouk | `/nl/bower` | gender=woman, pronouns=she/her, section saved |
| 12 | `12-bower-looking-anouk.png` | Anouk | `/nl/bower` | API: intent=relationship, birthYear=1992, city=Antwerpen |
| 13 | `13-bower-story-anouk.png` | Anouk | `/nl/bower` | bio persisted verbatim |
| 14 | `14-bower-photos-anouk.png` | Anouk | `/nl/bower` | 1 photo, re-encoded to 1600px wide |
| 15 | `15-invite-filled-bram.png` | Bram | `/nl/invite` | Anouk's code + Bram's email filled |
| 16 | `16-bower-identity-bram.png` | Bram | `/nl/bower` | gender=man, pronouns=he/him, section saved |
| 17 | `17-introductions-anouk.png` | Anouk | `/nl/introductions` | Bram's card + the same-city why-bullet |
| 18 | `18-intro-pending-anouk.png` | Anouk | `/nl/introductions` | API: outgoingInterestUsed=true, pendingInterest set |
| 19 | `19-introductions-bram.png` | Bram | `/nl/introductions` | Anouk's card rendered |
| 20 | `20-match-bram.png` | Bram | `/nl/introductions` | API: 1 match; page shows 'Jouw matches' |
| 21 | `21-conversation-opener-bram.png` | Bram | `/nl/conversations/…` | opener ('Jullie opener') + message list rendered |
| 22 | `22-message-sent-bram.png` | Bram | `/nl/conversations/…` | API: exactly 1 message with the sent body |
| 23 | `23-match-anouk.png` | Anouk | `/nl/introductions` | API: closure=matched; match + 'Open gesprek' shown |
| 24 | `24-conversations-list-anouk.png` | Anouk | `/nl/conversations` | API: 1 conversation; list rendered |
| 25 | `25-conversation-anouk.png` | Anouk | `/nl/conversations/…` | Bram's message with the 'Je match' label |

## Regenerating

Prerequisites — the same as the committed browser suite:

- a dev Postgres on `localhost:5432` (`bowerbird`/`bowerbird`),
- a browser backend: chromium + chromedriver in the Nix dev shell
  (`E2E_BROWSER=chromium`), or Firefox + geckodriver (the default; on
  NixOS: `nix run nixpkgs#geckodriver`),
- built contracts/API/web (`pnpm build` — the tour serves the real build
  with the production CSP).

Then:

```sh
E2E_BROWSER=chromium pnpm --filter @bowerbird/e2e screenshots   # dev shell
pnpm --filter @bowerbird/e2e screenshots                        # firefox
```

The tour drops and recreates `bowerbird_tour` itself, writes all 25 PNGs +
`manifest.json` to this directory, and cleans up after itself (no orphaned
drivers or stack children). It takes a few minutes — most of it is the
stack build.