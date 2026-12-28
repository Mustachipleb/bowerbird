# Records of processing — GDPR Art. 30 (M6 — TODO P4-4)

**Status: INPUTS FOR LEGAL REVIEW.** This is the Art. 30 record of processing
activities (ROPA) for Bowerbird, grounded in the implemented data model
(`apps/api/src/db/schema.ts`) and the published retention schedule
(`docs/retention.md`). It does **not** assert a compliance sign-off; the
controller/contact details and the final review are **[HUMAN]** (see
`docs/launch-checklist.md`).

**Controller:** Bowerbird vzw/ASBL (entity registration is **[HUMAN]** —
Phase 0 admin, spec §6.1/§8.2). Contact/DPO: see `docs/launch-checklist.md`.
**Processing:** EU-only (self-hosted EU VPS). **Sub-processors:** email
provider, photo storage, hosting (see §4).

---

## 1. Processing activities

### 1.1 Identity & access

| | |
| --- | --- |
| **Purpose** | Member sign-in (magic link, passkeys), session management |
| **Data** | email, locale, role; session token hashes; magic-link hashes; passkey public credentials (no secrets) |
| **Special category** | no |
| **Subjects** | members |
| **Lawful basis** | contract (Art. 6(1)(b)) |
| **Recipients** | email provider (magic links) |
| **Retention** | sessions until expiry (nightly purge); magic-link hashes expiry + 24h, purged on erasure; passkey credentials for account lifetime, deleted on erasure |
| **Transfers** | EU-only (email provider is the point to re-check — **[HUMAN]**) |

### 1.2 The bower (profile declarations)

| | |
| --- | --- |
| **Purpose** | store the declarations a member chooses to make; drive declared-only matching |
| **Data** | gender + gender note, pronouns, birth **year**, coarse city, bio, spoken languages, intent, relationship style, age range; questionnaire (values + pace); dealbreakers |
| **Special category** | **yes** — gender identity, sexual orientation (`attraction`), religion/belief (`faith.practice`), political opinion (`politics.engagement`) |
| **Subjects** | members |
| **Lawful basis** | contract; **explicit consent (Art. 9(2)(a))** for special-category declarations — optional, granular, declining never degrades the core service |
| **Recipients** | none beyond the platform (matching is internal) |
| **Retention** | account lifetime; row deleted on erasure |
| **Transfers** | none |

### 1.3 Photos

| | |
| --- | --- |
| **Purpose** | member photos shown to eligible matches |
| **Data** | re-encoded, **EXIF/GPS-stripped** JPEG + metadata (dimensions, size) |
| **Special category** | no (but images can reveal gender — treated with care) |
| **Subjects** | members |
| **Lawful basis** | contract |
| **Recipients** | photo storage (local volume or S3-compatible, EU) |
| **Retention** | account lifetime; artifact deleted storage-first on erasure |
| **Transfers** | EU-only |

### 1.4 Daily introductions, interests & matches

| | |
| --- | --- |
| **Purpose** | generate the daily introduction set (fair-exposure scheduling), run interest rounds, form matches |
| **Data** | daily introduction sets (exposure ledger), interests (yes-only), matches (ordered pair) |
| **Special category** | indirect (eligibility reads the §1.2 declarations; the ledger itself holds ids + band/why metadata) |
| **Subjects** | members |
| **Lawful basis** | contract |
| **Recipients** | none |
| **Retention** | kept (the ledger is the scheduler's only input); the member's own viewer rows removed on erasure |
| **Transfers** | none |

### 1.5 Conversations

| | |
| --- | --- |
| **Purpose** | messaging between matched members |
| **Data** | conversations + message bodies |
| **Special category** | no (content is whatever members write) |
| **Subjects** | members |
| **Lawful basis** | contract |
| **Recipients** | none |
| **Retention** | 30 days dormant → archived (restorable); 180 days after archive → purged (messages cascade) |
| **Transfers** | none |

### 1.6 Trust & safety (report/block, moderation, appeals, transparency)

| | |
| --- | --- |
| **Purpose** | notice-and-action reports, bilateral blocks, human moderation, appeals/complaints, transparency aggregates, statements of reason |
| **Data** | blocks, reports (+ details, resolution, statement), appeals/complaints, moderation markers (suspension/ban timestamps), append-only audit log |
| **Special category** | no |
| **Subjects** | members (reporters, reported, affected); audit references ids |
| **Lawful basis** | legitimate interest (safety of others) + legal obligation (DSA Art. 16/17 statement-of-reason); Art. 17(3)(e) retention after erasure |
| **Recipients** | none (admin-only surfaces; the transparency page is aggregate-only) |
| **Retention** | retained **anonymised** after account erasure (Art. 17(3)(e)); user ids then point at an anonymised row |
| **Transfers** | none |

### 1.7 Notifications (email + web push)

| | |
| --- | --- |
| **Purpose** | opt-in "new match" / "new message" notifications |
| **Data** | notification preferences (booleans); email address; push endpoint + device keys (metadata, no content) |
| **Special category** | no |
| **Subjects** | members |
| **Lawful basis** | **consent (Art. 6(1)(a))** — default **off**, per event, reversible; push also requires browser permission |
| **Recipients** | email provider; browser push service (payload is neutral: `{title, body, url}` — no content, no names) |
| **Retention** | preferences for account lifetime; push subscriptions deleted on unsubscribe/erasure/404-410 |
| **Transfers** | EU-only; push service operated by the browser vendor — re-check **[HUMAN]** |

### 1.8 Intake (interest form for people without an invite)

| | |
| --- | --- |
| **Purpose** | cohort review for the invite-only beta (spec §3.1) |
| **Data** | email, city, declared gender |
| **Special category** | **yes** — declared gender |
| **Subjects** | intake submitters (not yet members) |
| **Lawful basis** | consent (pre-contractual; no queue position is offered or implied) |
| **Recipients** | email provider (decision communication) |
| **Retention** | **12-month hard ceiling** (`INTAKE_RETENTION_DAYS = 365`, nightly purge) |
| **Transfers** | EU-only |

### 1.9 Account export & erasure (data-subject rights)

| | |
| --- | --- |
| **Purpose** | GDPR Art. 15/20 export and Art. 17 erasure; the optional anonymous "why are you leaving?" at the erasure moment (product decision 2026-12-28) |
| **Data** | the member's own data across all activities above; the resting marker (`resting_until`, `resting_indefinitely`); exit feedback — reason keys + day only, **no member link**, no free text |
| **Lawful basis** | legal obligation (data-subject rights); legitimate interest (product learning, anonymous) |
| **Retention** | export is on-demand; erasure anonymises + releases the address, retains safety records anonymised; exit feedback rows are anonymous aggregates (they say nothing about any person) |

## 2. Special-category data summary (Art. 9)

Processed **only** on explicit, optional consent: gender identity, sexual
orientation, religion/belief, political opinion (activities 1.2, 1.8).
Matching treats an undeclared special-category preference as unconstrained.

## 3. Categories of recipients

Email provider, photo storage, hosting, browser push service (§1). **No
analytics, no trackers, no ad processors, no age-assurance/ID vendors.**

## 4. Sub-processors & transfers

EU-only processing and hosting. The operator's chosen email provider, storage
driver, and hosting region are deployment decisions; **re-confirm no unlawful
international transfer** when the operator picks them — **[HUMAN]** (see
`docs/launch-checklist.md` and `deploy/.env.example`).

## 5. Security of processing

Hashed tokens at rest, passkeys, rate limiting, redacted structured logs,
`private, no-store` headers, EXIF stripping, role-gated moderation,
append-only audit (see `docs/dpia.md` §10).

## 6. Review & sign-off — [HUMAN]

**[HUMAN]** Controller identity, contact/DPO details, sub-processor
confirmation, and the Art. 30 review sign-off. This record is complete enough
for counsel; it does not replace a sign-off.