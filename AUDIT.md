# Bowerbird — Audit of Milestones M0–M2

**Date:** 2026-12-26
**Scope:** repository state at `d0e2181` (M2 complete), audited against
`bowerbird-spec.md` v0.5, `HANDOFF.md`, and `docs/architecture.md` (M0–M2
acceptance criteria plus binding product constraints).
**Method:** full read of the application code, contracts, schema/migrations,
web UI, deployment/CI config, tests, and documentation; ran `pnpm lint`,
`pnpm typecheck`, `pnpm i18n:check`, and the unit test suites.

## Verdict summary

| Milestone | Verdict | Summary |
|---|---|---|
| **M0 — Foundations** | **Pass** | Monorepo, API + web skeletons, contracts/config packages, tests, CI, Dockerfiles, compose stacks, Caddy, docs and secrets documentation are all present and coherent. |
| **M1 — Identity** | **Mostly pass — one significant spec defect** | Auth (magic link + passkeys), sessions, transactional redemption, intake, admin seed and privacy defaults are solid. **The invite budget formula permanently caps lifetime invites at 5 instead of capping the banked balance at 5** (spec §3.1). Several smaller robustness/i18n points below. |
| **M2 — Bower** | **Pass with gaps** | Six-section profile editor, identity/pronouns/attraction, photos with real EXIF/GPS stripping, dealbreakers, 18-value questionnaire + pace card, and nl/fr/en catalogues are implemented. Gaps: the "error envelope everywhere" claim is not true for non-`HttpException` errors, server validation messages are untranslated and shown raw in nl/fr UI, photo quota is race-prone, and the committed browser E2E/accessibility gates are absent. |

**Unit/quality checks run locally:**
`pnpm i18n:check` ✅ (227 keys × 3 locales) · `pnpm lint` ✅ ·
`pnpm typecheck` ✅ · `packages/contracts` 44 tests ✅ · `apps/web` 39 tests ✅ ·
`apps/api` 53 tests ✅. The e2e/integration suites were not run in this audit
(they require Postgres); they are wired into CI.

---

## 1. Requirements traceability

### M0 — Foundations (HANDOFF §6)

| Requirement | Status | Notes |
|---|---|---|
| Root `.gitignore`, `.env.example` files | ✅ | `apps/api/.env.example`, `deploy/.env.example`; `.idea/`, build output, env files ignored. |
| pnpm workspace: web, api, contracts, config | ✅ | Strict TS, shared presets, contracts build before apps. |
| Web: React Router framework mode, Vite, SPA, nl/fr/en smoke | ✅ | React Router v8 upgrade approved and recorded in `docs/architecture.md` §0.1. |
| API: NestJS, `GET /api/health`, OpenAPI `/api/docs`, Zod config | ✅ | Health checks DB; fail-fast env validation with production guards. |
| Tests wired (Jest API, Vitest web/contracts) | ✅ | Real tests in all three workspaces. |
| `compose.dev.yml` Postgres 17 + Mailpit | ✅ | |
| Multi-stage, non-root, Node LTS, frozen-lockfile images | ✅ | Also pre-creates `/data/photos` owned by `node` (M2 note §0.8). |
| Production compose + Caddy, private Postgres, healthchecks, pinned tags | ✅ | Postgres has no published port; tags env-driven. |
| CI / release / deploy workflows | ✅ | CI adds e2e, integration, Docker smoke; release pushes `sha-<short>` + `latest`; deploy pulls, migrates one-shot, restarts. |
| README, docs sync | ✅ | README is thorough and secrets are documented. |

### M1 — Identity (HANDOFF §7, architecture §8, spec §3.1)

| Requirement | Status | Notes |
|---|---|---|
| Schema baseline (`users`, `sessions`, `invites`, `magic_links`, WebAuthn, intake, audit) | ✅ | Secrets hashed at rest; soft-delete marker; no behavioural/metric columns; intake has no queue-position column. |
| Magic-link auth, single-use 15-min TTL, no enumeration | ✅ | Hashed tokens, transactional `FOR UPDATE` consumption, uniform responses/error page, localized templates. |
| Passkeys (optional add-on) | ✅ | SimpleWebAuthn, `attestationType: none`, ownership-scoped delete, synthetic authenticator tests. |
| Sessions (opaque token, hash at rest, cookie flags, housekeeping) | ✅ | httpOnly/SameSite=Lax/Secure-in-production; nightly purge. |
| Invite codes: 16-char, single-use, 30-day, hashed/normalized, vouching | ✅ | Consumption locks invite and binds `redeemedById`; genesis codes uncharged to members. |
| **Invite budget: 2/month, banked up to cap 5** | ❌ | **Formula caps lifetime earned invites at 5, not the bank.** See F1. |
| Curated intake, no waitlist/queue | ✅ | Contract/schema/UI structurally cannot expose a position. |
| Admin seed + genesis codes + audit log | ✅ | Minor doc mismatch: architecture §0 M1.16 claims admin seed carries 18+ attestation; script does not. |
| Privacy: no analytics, EU-only, `@scarf/scarf` blocked, minimal uploads | ✅ | Good posture throughout. |

### M2 — Bower (architecture §0 M2, §8, spec §4.1/§4.2)

| Requirement | Status | Notes |
|---|---|---|
| Section-wise profile editor, six cards, no completeness metric | ✅ | `profiles` 1:1 with users, created empty; PUT patch semantics; no score/progress/streak anywhere. |
| Identity: gender presets + free-text note, pronouns, attraction set, no orientation labels, all optional | ✅ | Explicitly documented product decision; Art. 9 framing present. |
| Looking for: intent, relationship style, birth **year**, coarse city, age range | ✅ | No date of birth, no geolocation. Minor cross-field validation gap (F6). |
| Story: plain bio, no prompts/scored counters | ✅ | |
| Photos: re-encode, ≤1600px, EXIF/GPS stripped, format sniffing, 10 MB limit, 6-photo cap, owner-only | ✅ | Pipeline and byte-level EXIF tests are genuinely strong. Quota race and delete ordering are quality issues (F4). |
| Dealbreakers: structured topics, conditional smoking `willingToQuit` | ✅ | Contract rejects `willingToQuit` for non-occasional; UI respects it. UX/error gaps in F7. |
| Questionnaire: 18 curated values, pick ≤5, unranked + pace card | ✅ | Values are unique, unranked; no scoring. |
| nl / fr / en live, no hardcoded user-facing strings, CI parity | ⚠️ | Catalogue parity is enforced and complete, but server validation strings and the root error boundary bypass it (F3). |
| One error envelope everywhere (`{code, message}`) | ⚠️ | Filter covers `HttpException` only; generic `Error`s still return Nest's `{statusCode, message}` shape (F2). |
| Integration + browser E2E + accessibility verification | ⚠️ | Integration tests are strong and committed; the browser E2E suite is local-only/uncommitted and no axe/Playwright gate exists in the repo (F9). |

### Binding product constraints (HANDOFF §3, spec §2/§7)

- **Bilateral opt-in / no public metrics / no urgency / no dark patterns:**
  upheld so far (nothing in M1–M2 exposes rejection, counts, rankings,
  streaks, timers, or engagement prompts). Invite balances are own-account
  only. The "X of 5 selected" value picker is a cap indicator, not a profile
  completeness score.
- **Declared-only matching ready:** profile stores only declarations; no
  behavioural or inferred columns exist.
- **Designed to end:** no feed/re-engagement mechanics in the product UI.
- **Funding detached:** no payments, ads, data sales, or feature gating.
- **Privacy:** EXIF stripping proven on stored bytes, stored keys are
  server-generated and path-traversal guarded, city is coarse/free-text only,
  no analytics SDKs. PII still appears in application logs (F8).
- **18+:** attestation at invite redemption and intake; spec/architecture
  decision to skip third-party assurance is faithfully reflected. Seed admin
  path and unconditional UI payload are noted below.
- **Spec onboarding items not yet implemented:** light identity verification
  and the wider onboarding questionnaire are intentionally later/partly
  superseded; note that "light identity verification" (spec §3) is still not
  assigned an explicit later milestone.
- **Interest spaces / dues / payments:** correctly out of scope.

---

## 2. Findings

### High priority

#### F1 — Invite budget permanently stops after 5 lifetime invites (spec §3.1)

`apps/api/src/invites/balance.ts:65-66`:

```ts
const earned = Math.min(cap, wholeMonthsBetween(input.createdAt, now) * perMonth);
return Math.max(0, earned - input.issued);
```

Spec §3.1: *"every member in good standing gets 2 invites per month, banked up
to a cap of 5."* The cap applies to the **unspent balance**, not to lifetime
earnings. The current formula caps *cumulative earned* at 5 minus all-time
issued. A member who uses 2 invites in month 1 and 2 in month 2 will have:

- month 3: `min(5, 3×2) − 4 = 1` (should be 2)
- month 4: `min(5, 4×2) − 6 = 0` (should be 2)
- every month thereafter: **0**, forever.

So any member who ever uses 5 invites is permanently locked out of inviting,
contradicting "replenished by time and standing only". Unit and integration
tests currently encode the same wrong model (`balance.spec.ts`,
`identity.integration-spec.ts:170` comment "capped at 5, minus 1 issued").
Because the formula only takes a lifetime issued count, the correct
time-based bank also needs issuance timestamps (or a stored remaining-bank
ledger updated transactionally per issuance):
`balance(t) = min(cap, balance(t−1) + monthlyAccrual)`, drawn down on each
issue (and 0 while paused). Fix before M3/beta; add a regression test for a
member issuing regularly over many months.

#### F2 — "One error envelope everywhere" is not actually global

`apps/api/src/common/error-envelope.filter.ts:20` is `@Catch(HttpException)`.
Nest's default exception filter still handles any non-`HttpException` (a
thrown `Error` from storage I/O, sharp/DB failures, or the defensive
`throw new Error(...)` paths in `ProfilesService`). Those responses keep
Nest's default `{ statusCode: 500, message: "Internal server error" }` shape,
violating the contracts' `{ code, message }` promise and the explicit M2
decision (architecture §0 M2.4: "normalises every non-2xx… 5xx→`internal_error`").
Catch `unknown` (or add a second `@Catch()` filter) and emit
`{ code: "internal_error", message: … }` with no internals, with a test for
a plain thrown `Error`.

#### F3 — i18n gap: untranslated server validation errors and hardcoded error page

- `SectionCard.fieldError()` renders `error.fields[field][0]` directly from
  the API. Those are Zod/English messages (e.g. "Too small: expected string
  to have >=2 characters", "ageRangeMin must not exceed ageRangeMax",
  "Attraction options must be unique"). On `/nl` and `/fr`, users see English
  validation text under controls. This conflicts with the "no hardcoded
  user-facing strings / nl, fr, en from day one" acceptance criterion.
  Either return stable error codes per field and translate in the web
  catalogues, or localize messages server-side from the user's locale.
- `apps/web/app/root.tsx:48-55` hardcodes the entire `ErrorBoundary` copy in
  English ("Oops!", "An unexpected error occurred.", …), outside the i18n
  system. The i18n parity script only checks catalogue keys, so these are
  invisible to CI.

### Medium priority

#### F4 — Photo cap is race-prone; delete can orphan bytes

- `PhotosService.upload` (`photos.service.ts:80-95`) counts rows and inserts
  in separate statements with no transaction/row lock/constraint. Two
  concurrent uploads at 5 photos both pass the check and produce 7. Lock the
  owner's user row (as invite creation does) or enforce the cap with a
  transactional check/DB constraint.
- `deleteForOwner` (`photos.service.ts:162-169`) deletes the DB row first and
  only then calls storage delete. If storage fails, the API returns a 500
  (non-envelope, see F2) after the row is already gone and the artifact is
  orphaned. Consider deleting the artifact first, or recording/retrying
  cleanup, and return a consistent error if storage is unavailable.
- Upload already rolls back the stored object if the DB insert fails — good.

#### F5 — Query cache not cleared on logout/account switch (privacy/staleness)

`AccountPage` logout (`routes/$lang.account.tsx:32`) does
`setQueryData(["session"], null)` but leaves `["profile"]`, `["photos"]`,
`["passkeys"]`, and `["invite-balance"]` cached. If another member signs in
in the same tab (especially via passkey without a full reload), the previous
member's special-category profile/photos can be served from the 30s-fresh
cache or shown while refetching. Call `queryClient.clear()` (or remove
user-scoped keys) on logout and on identity change.

#### F6 — Persisted age range can be inverted via partial updates

`profileUpdateSchema` only checks `ageRangeMin <= ageRangeMax` when both keys
appear in the same PUT (`packages/contracts/src/profile.ts`). A client can
store `ageRangeMax: 30`, then PUT `{ ageRangeMin: 40 }`; the merged row is
invalid and M3 matching will have to defend against it. Validate the merged
state in `ProfilesService.update` (or require/validate the pair against the
existing row) and return a field-scoped validation error.

Also `LookingForSection.numberOrNull` (`LookingForSection.tsx:21-27`) turns
any non-integer input into `null`, silently clearing a field instead of
surfacing validation. Minor but surprising data loss.

#### F7 — Dealbreakers/Questionnaire UX and silent failure paths

- `SectionCard` only shows a generic banner for non-validation errors. Any
  `validation_failed` response in `DealbreakersSection` or
  `QuestionnaireSection` renders nothing at all because neither wires
  `fieldError` or a validation banner. The user sees no feedback on a failed
  save.
- Partner selectors in `DealbreakersSection` (`smokingPartner`,
  `faithPartner`, `politicsPartner`) are always enabled, but `handleSave`
  only includes them when the corresponding own-topic is non-empty. A user
  can pick "Non-smokers only" or "Shares my faith" without first choosing
  their own habit/practice, save successfully, and silently lose the choice.
  Either make the parent topic required to show partner controls, or accept
  partner-only declarations.
- `PhotosSection` does not reset the file input on upload failure; selecting
  the same file again after a transient error will not fire `change`.
  Network/unknown errors are also not shown (`uploadError`/`deleteError` only
  branch on `ApiError`), unlike the generic handling in other forms.

#### F8 — Logging convention still open; PII in logs

`app.module.ts:25` still says `TODO(M2): pino structured logging
(nestjs-pino) with redaction` — this M2 item was not done. Meanwhile
`MailService` logs full recipient email addresses (`mail.service.ts:63,73`),
and other services log user IDs. Under the project's privacy posture,
emails are personal data and should not appear in logs; default Nest console
output is also unstructured. Implement redacted structured logging (or at
minimum remove emails from log lines) before beta.

#### F9 — Browser E2E and accessibility gates are not in the repo/CI

Architecture §7 lists Playwright E2E and automated axe checks; M2 note §0.9
describes a "21 check" Firefox/WebDriver suite that is explicitly *local and
not committed*. CI currently runs unit, API e2e (health/OpenAPI only), and
API integration tests — no browser-level verification, no accessibility
automation (WCAG 2.2 AA is an acceptance criterion). A core M2 flow
(sign-in → six sections → photo upload/strip) has no reproducible end-to-end
test in the repository. Commit the browser suite or add Playwright + axe to
CI before relying on "M2 done".

### Low priority / code quality

- **Doc/contract mismatch on clearing structured fields:** README says "an
  omitted field is untouched, `null` clears it", but `dealbreakers` and
  `questionnaire` are not nullable in `profileUpdateSchema`; clients clear
  them by sending `{}`. That works in the UI, but the documented rule is not
  universal. Either allow `null` (normalising to `{}`/`[]`) or document the
  exception.
- **Photo error code inconsistency:** `mapUploadError` maps `too_large` to
  `PayloadTooLargeException` but with `code: ErrorCodes.VALIDATION_FAILED`
  rather than `payload_too_large` (which the global filter uses for multer's
  413). Usually hidden by multer's limit, but the two paths disagree.
- **Photo responses lack cache/privacy headers:** authenticated photo bytes
  have no `Cache-Control: private/no-store` (or ETag). Prefer explicit
  private/no-store so special-category-adjacent media is not cached by shared
  intermediaries.
- **Email template hardcodes 15 minutes** (`email-templates.ts`) while
  `MAGIC_LINK_TTL_MINUTES` is configurable; templates will lie if the TTL is
  changed.
- **`birthYearSchema` max computed once at module import** (`new
  Date().getFullYear() - 18`). A long-running process crossing New Year keeps
  last year's ceiling until restart; use a refinement/function.
- **Magic-link consumption uses GET** and state-changes on the request.
  Email link scanners/prefetchers can consume a link before the user clicks
  it (and could create an account bound to the scanner's request). Common
  trade-off, but worth hardening (e.g. landing page + POST confirm) if the
  provider does link scanning.
- **Soft-deleted email re-registration:** `users_email_key` is unique over
  all rows while `consume` ignores soft-deleted users and tries to insert;
  an erased member re-invited with the same email will hit a unique
  constraint 500. Revisit with M5 erasure workflow.
- **Passkey challenge map has no expiry sweep**; expired entries accumulate
  unless consumed. Small memory leak, bounded in practice by throttling.
- **Docs overstate two things:** architecture §0 M2.2 says the S3 driver is
  "unit-tested", but `storage.spec.ts` only tests `LocalDiskDriver` and
  `photoStorageKey`; architecture §0 M1.16 says admin seed includes the 18+
  attestation, but `scripts/seed.ts` has no attestation flag. Also stale
  TODOs (`TODO(M1)` in `routes/home.tsx`/`$lang.tsx`; `TODO(M2)` in
  `i18n/config.ts` despite bundled catalogues and translated emails) and the
  architecture's planned generated OpenAPI typed client was replaced by
  hand-written `lib/api.ts` + Zod parsing without recording the decision.
- **Web accessibility polish:** `Field` hints are rendered with an id but no
  control sets `aria-describedby` to `${id}-hint` (only errors are wired);
  `StorySection`'s textarea duplicates this and hides the hint when an error
  is present; each photo's remove button has the identical accessible name
  "Remove" without the photo number; `root.tsx` sets no document title/meta
  description; no lang/locale-aware title. Validation messages in controls
  are announced only on render, not via a persistent summary.
- **Age-attestation payloads:** `InvitePage` and `IntakeForm` always send
  `ageConfirmed: true` rather than the checkbox state (the disabled submit
  button is the only guard for the latter in `IntakeForm`, which could be
  bypassed by programmatic submit/Enter in some browsers). Send the actual
  state so the client payload matches the UI.
- **Identity/attraction copy:** Identity section intro literally says
  "Special-category data: …" to end users. Accurate legally, but likely
  should be plain-language framing rather than compliance jargon; the
  underlying optionality is well designed.
- **`DealbreakersSection` / `QuestionnaireSection` local state initialisation**
  only reads the profile once. Because the parent replaces the profile after
  saves in sibling sections, local state stays valid, but a future reset/
  refetch (e.g. account switch or external update) will not resync. Consider
  keying/deriving state from `profile.updatedAt` or using controlled form
  state per save.

---

## 3. Strengths worth preserving

- **Contracts are the real seam:** strict Zod schemas shared by API, web and
  tests, with explicit comments tying each rule to spec sections; no
  `class-validator`, no duplicate DTOs. Zod error envelopes with field paths
  are a good foundation (once localized, F3).
- **Security hygiene is strong:** hashed session/magic-link tokens, atomic
  `FOR UPDATE` link/invite consumption, uniform no-enumeration responses,
  origin allow-list, throttling, path-traversal-safe local storage,
  server-generated keys, `@scarf/scarf` install script blocked.
- **Photo pipeline is honest:** re-encode + auto-orient + resize + EXIF/GPS
  stripping, format sniffed from bytes, and — importantly — tested against a
  hand-built GPS EXIF fixture on the bytes returned over HTTP, not just
  metadata calls.
- **Product constraints are encoded structurally:** no queue-position column
  in intake, no behavioural/metric columns in profile, no completeness
  score, no orientation labels, declared-only profile fields, no urgency
  copy. The schema and contracts make anti-patterns hard to add silently.
- **Deployment is pragmatic and reproducible:** multi-stage non-root images,
  frozen lockfile, private Postgres, healthchecks, one-shot migrations, CI
  quality + integration + Docker smoke, release tags. Docs and decision
  records are updated per milestone (aside from the small overclaims noted).
- **Test quality (where present) is good:** deterministic invite-month
  clamping tests, WebAuthn mock ceremony tests, contract edge-case tests,
  profile section-wise integration tests, UI capability tests (smoke/no raw
  keys). The gap is browser/E2E and a11y coverage, not unit rigor.

---

## 4. Recommended actions before starting M3

1. **Fix F1 (invite budget)** with a time-based bank model (issuance
   ledger/timestamps or transactional bank balance) and rewrite the
   misleading test.
2. **Fix F2 (global error envelope)** and add a plain-`Error` test.
3. **Fix F3 (i18n validation + error boundary)** before more forms are
   added; stable field error codes are the cleanest path.
4. **Fix F4/F5/F6/F7** — photo quota/delete consistency, query-cache clear
   on logout, merged age-range validation, and dead-end save/error UI.
5. **Close the M2 process gaps:** commit E2E/accessibility checks into CI,
   implement redacted logging (F8), and clean up the documented-but-missing
   items (S3 driver test, seed attestation, stale TODOs).
6. Re-run full CI (including integration/e2e) and update `docs/architecture.md`
   §0 with the resolutions and any deviations (OpenAPI typed client,
   photo storage decision already recorded).

---

## 5. General technical & architectural assessment

**Bottom line:** yes — the codebase holds up well for a milestone-stage
product and is structurally sound enough to carry M3–M6 without a rewrite.
It is noticeably above the average early-stage codebase in discipline:
strict TypeScript, shared runtime-validated contracts, real integration
tests, meaningful documentation and decision records, privacy-minded schema
defaults, and pragmatic single-VPS infrastructure. It is **not yet
beta-hardened**: the open findings above (especially F1, F2, F3, logging,
E2E/a11y gates) are real, and a few architectural seams will need attention
as matching, conversation and moderation arrive.

### 5.1 Architecture & layering

**Strong points**

- **Clear modular boundaries by domain:** Nest modules map cleanly to auth,
  invites, intake, profiles, photos, health, housekeeping; the web app is
  split into routes, feature components, shared UI primitives, i18n and a
  thin API client. The dependency direction is sensible: web → contracts;
  API → contracts + DB; no cross-app imports.
- **Contracts are load-bearing, not decorative:** Zod schemas are shared by
  server validation, services' serialization, client response parsing and
  tests. This is the right seam for a full-stack TypeScript monorepo and
  gives strong runtime safety despite HTTP boundaries.
- **Deliberate use of pure domain functions where fairness/safety matter:**
  `availableInvites`, invite code generation, photo pipeline and session
  token helpers are isolated and unit-testable. The M1/M2 architecture notes
  explicitly anticipate a pure, deterministic matching layer for M3; that is
  the right pattern to continue.
- **Pragmatic over-engineered avoidance:** direct Drizzle queries in
  services instead of a repository abstraction, hand-rolled Tailwind
  primitives instead of a UI kit, in-memory challenge/throttle stores for a
  single instance — these are reasonable explicit trade-offs at this scale,
  and several are documented as such. Avoid adding generic abstractions
  prematurely.

**Architectural strains to watch**

- **Services throw transport-level exceptions.** `ProfilesService`,
  `PhotosService`, `InvitesService`, `PasskeysService` mix domain logic with
  Nest `HttpException` subclasses (`NotFoundException`,
  `ConflictException`, `PayloadTooLargeException`, …). It works and keeps
  controllers thin, but it couples the domain layer to HTTP and makes pure
  domain reuse/tests harder. For M3 (matching/fair exposure), keep the core
  scheduling/eligibility logic in a Nest-free, DB-free pure layer and map
  errors at the boundary; use the existing services as orchestration only.
- **Two competing API-contract mechanisms.** `packages/contracts` Zod
  schemas are the real source of truth, while Swagger/OpenAPI is generated
  from controller signatures without request/response DTO metadata — so
  `/api/docs-json` describes paths but not the actual payload shapes. The
  planned generated OpenAPI typed client never happened; `lib/api.ts` is
  hand-written with per-call Zod parsing. This is defensible (Zod is stricter
  at runtime), but document the decision and make OpenAPI useful or clearly
  informational. Right now the docs and the real contract drift apart.
- **Primary-key-only query surface on `profiles`.** M3 eligibility (mutual
  orientation/gender, intent, age range, coarse location/language,
  dealbreakers) will run against mostly unindexed `text`/`jsonb` columns
  with no normalization or GIN/expression indexes. At beta scale (~hundreds
  to thousands) sequential scans are fine; at national scale this becomes
  the main performance cliff. Decide early whether matching reads a
  denormalized/indexed projection rather than querying JSONB ad hoc.
- **Validation and DB constraints are split.** Enum/structured integrity is
  enforced only in Zod; Postgres stores free `text`/`jsonb` with few check
  constraints and no photo-count/age-range constraints. That is consistent
  with the M1 convention and keeps migrations easy, but any future writer
  that bypasses the API (admin scripts, jobs, data fixups) can insert
  invalid states. For high-integrity invariants that M3 depends on, add
  selective DB constraints or a single write gateway.
- **Duplicate limits/constants outside contracts.** `MAX_PHOTOS = 6` in the
  web UI duplicates `MAX_PHOTOS_PER_MEMBER`; `max={5}` in the questionnaire
  UI duplicates `.max(5)` in contracts; the upload limit and magic-link TTL
  are repeated in copy/templates. Export shared limits/constants from
  `packages/contracts` (or expose them in responses) so UI, copy and server
  cannot silently diverge.

### 5.2 Frontend architecture

- **Appropriate state model for the size:** TanStack Query for server state
  and local component state for forms; no Redux/Zustand overkill. SPA mode
  with React Router framework routing is clean; locale lives in the URL.
- **Repetitive section-form pattern:** each bower section repeats
  `useState` initialisation + `handleSave` + `SectionCard`. It is readable
  now (six small cards) but will be fragile as editing expands. The local
  state also won't resync on external profile updates/refetches. Extract a
  small section-form helper/hook when the next editing surface arrives, and
  clear/scope query caches per user (F5).
- **Route guards duplicate** across account/bower pages; a shared
  `RequireSession` route component would centralise redirect/loading/error
  behaviour and avoid treating session transport errors as "signed out".
- **i18n architecture is good in shape but needs discipline at the edges:**
  bundled catalogues, URL-driven locale, parity script in CI, localized
  server email templates. The weak points are raw server validation strings
  and the root error boundary (F3); also the initial `<html lang>` is nl
  until the client effect runs, which can flash the wrong language on
  `/fr`/`/en` and is not great for prerendering/SEO later (pre-rendering was
  already deferred). Consider initialising i18n from the route segment
  synchronously before first render.
- **Accessibility foundations are deliberate** (labels, `aria-invalid`,
  `aria-describedby`, `role=alert`, chips as `aria-pressed` buttons) but
  uneven: hints aren't wired, repeated "Remove" labels lack context, and
  there is no automated axe gate. WCAG 2.2 AA is an acceptance criterion, so
  this belongs in CI rather than review.
- **No document title/meta and no global localized error page**; minor now,
  relevant for a public landing page.

### 5.3 Security & privacy architecture

- **Above-average baseline:** opaque 256-bit tokens hashed at rest, no
  passwords/OAuth, transactional single-use magic links, uniform
  no-enumeration responses, ownership predicates in SQL for photos/passkeys,
  `SameSite=Lax` + Origin allow-list, rate limiting, configurable CORS-style
  origin check, path-traversal guard in local storage, server-generated
  object keys, EXIF/GPS stripping, and install-script telemetry blocked.
- **Known operational posture:** single-instance in-memory throttling and
  WebAuthn challenges are documented limits; proxy TLS terminates at Caddy;
  secrets live in env/.env; no analytics SDKs; EU-only deployment guidance.
- **Hardening still to do (some tracked for M5/M6):** structured redacted
  logging and removal of emails from logs (F8), CSP/security header pass
  (Caddy has baseline headers but no CSP), GET magic-link scanner risk,
  photo cache headers, soft-deleted email re-registration (F2/M5),
  backup/restore and retention schedule (M6). None are architectural
  blockers, but they should not be forgotten.
- **Data minimisation is encoded well:** coarse city, birth year only,
  optional Art. 9 fields, no behavioural/profile-metric tables, intake
  structurally has no queue field. Good alignment between spec principles
  and schema/code, not just copy.

### 5.4 Testing & quality engineering

- **Good test pyramid foundation:** contract/Vitest unit tests for validation
  and pure functions; API Jest unit tests; integration tests over real HTTP
  with real Postgres (including transactional invite/magic-link flows,
  section-wise profile semantics, EXIF stripping on served bytes, photo
  caps/ownership); web component tests for bower sections and i18n keys.
  Tests are readable and tied to product rules.
- **Main test gaps:** no committed browser/E2E suite or axe accessibility
  checks in CI (F9); no concurrency tests for photo cap/profile update; no
  test for the non-`HttpException` envelope (F2); S3 driver untested despite
  doc claim; WebAuthn uses in-memory challenge store so multi-instance isn't
  covered; some tests currently lock in the incorrect invite-budget model
  (F1). Integration tests truncate the configured DB — the warning is
  documented, but a guard refusing non-test databases would be safer.
- **CI is well designed:** lint → typecheck → unit → API e2e → build → i18n
  parity, plus a Postgres integration job and Docker build smoke. Adding a
  committed browser/axe job and migration diff check would close the loop.
  Quality gates are fast and deterministic locally.

### 5.5 Data, persistence & operations

- **Schema is clean and readable**, migration history is committed and
  coherent; UTC timestamps; UUID primary keys; cascade rules thought
  through; append-only audit log; soft-delete marker ready for M5.
  `profiles`/`photos` 1:1 ownership is simple and appropriate.
- **Transaction hygiene is uneven:** invites/magic links use `FOR UPDATE`
  correctly; photo upload checks quota outside a transaction (F4); profile
  update does insert-then-update without a transaction, acceptable but worth
  a consistent transaction helper as write flows become multi-step.
- **Operational readiness is appropriate for pre-beta:** single VPS +
  Compose + Caddy is simple and documented; health check verifies DB;
  images small/non-root; config fails fast; S3 driver is a clean escape
  hatch from local volume. Missing observability (structured logs,
  error tracking, request IDs), backup/restore, and monitoring are correctly
  scheduled for M6 but should not slip past beta. Deploy automation is
  competent (pull → one-shot migrate → up) with secrets documented.

### 5.6 Maintainability & documentation

- **Documentation is a genuine strength:** spec, hand-off, architecture with
  milestone decision log, README with exact run/deploy procedures, and
  comments that explain *why* (privacy, fairness, accessibility) rather than
  narrating code. Spec precedence and decision records are followed in
  spirit.
- **But prose sometimes overclaims implementation:** "error envelope
  everywhere" (F2), "S3 driver unit-tested", "admin seed attestation",
  "21-check browser E2E" (local/uncommitted), and stale TODO descriptors
  (M1/M2 comments left behind). In a security/privacy-minded project, docs
  are part of the compliance surface — keep them literally true, and move
  dated TO-DOs into the milestone tracker.
- **Monorepo ergonomics:** strict config presets, consistent ESM, pnpm
  supply-chain gating, Nix dev shell pinned. One DX friction: workspace
  consumers import `@bowerbird/contracts` from `dist`, but dev scripts build
  contracts only once; editing contract schemas requires a manual rebuild
  (and API/web watch won't pick it up reliably). Consider a watch/dev
  condition or `tsc --watch` in the dev scripts. Also pin/lockfile
  maintenance is clean.

### 5.7 Does it hold up for what comes next?

**Yes.** The foundations are sound: modular Nest backend, shared Zod
contracts, Postgres/Drizzle, React Router SPA with i18n, Docker/CI, and a
privacy-first schema. M3 (matching) can be built cleanly by adding a pure
scheduling/eligibility domain layer, a pg-boss job runner, and a considered
query/index strategy for candidate retrieval; M4–M6 fit the existing module
map. The main things that would make the architecture creak are not present
yet: there is no god-service, no hidden coupling between apps, no
spec-violating data model, and no dependency on premature infrastructure.

The practical verdict:

- **Technical quality:** high for this stage; a few concrete defects and
  hardening gaps, not systemic design problems.
- **Architectural quality:** coherent and appropriately simple; the main
  debts are the API error/contract split, mix of transport concerns into
  services, unindexed/unconstrained profile data for future matching,
  duplicated constants, and missing observability/E2E gates.
- **Readiness:** good foundation to proceed to M3 **after** fixing F1–F3 and
  closing the small photo/cache/validation issues; beta launch still depends
  on M4–M6 plus the deferred logging/backups/accessibility work. It holds
  up, and with the listed corrections it will hold up well.
