# DPIA inputs — Data Protection Impact Assessment (M6 — TODO P4-4)

**Status: INPUTS FOR LEGAL REVIEW, NOT A COMPLETED DPIA.** This document
gathers the facts a DPIA needs (what is processed, why, the risks, and the
mitigations already built into the product). It deliberately does **not**
assert a DPIA conclusion, a compliance sign-off, or a DPO determination —
those are **[HUMAN]** legal/DPO decisions (spec §6.1, §11 item 4). A DPIA is
"strongly indicated" for Bowerbird (dating data + special-category data +
coarse location = high risk to rights and freedoms); this file is the raw
material for whoever performs it.

Grounding: every claim below points at code or a published doc that exists
today. Where something is a decision for a human, it is marked **[HUMAN]**.

---

## 1. Description of the processing

**Nature:** collection, storage, matching, and deletion of personal data,
largely automated, via a web application (PWA) and a REST API.

**Scope:** members of an invite-only, 18+ dating community (national Belgium
beta; nl/fr/en). Data subjects are the members themselves; there are no
employees-as-subjects and no children (18+ attestation at every entry point).

**Context:** Bowerbird is a bilateral opt-in dating service built explicitly
*against* the monetisation/gamification dynamics of incumbent apps (spec
§1/§2). That posture is a privacy mitigation: there is no behavioural
profiling, no engagement extraction, no ads, no data sales, no ranking.

**Purposes:**
1. Identity & access (magic-link email, passkeys, sessions).
2. Building a "bower" (declarations a member chooses to make).
3. Daily introductions (mutual, declared-only eligibility + fair-exposure
   scheduling) and interest rounds → matches.
4. Conversations between matched members.
5. Trust & safety (report/block, moderation, appeals, transparency).
6. Account export and erasure (data-subject rights).

## 2. Categories of personal data

| Category | Examples | Source |
| --- | --- | --- |
| Account data | email, locale, role, created/deleted timestamps | `users` |
| Resting marker | `resting_until` timestamp + `resting_indefinitely` boolean — a member-chosen pause; never a metric | `users` |
| Exit feedback | reason keys + day only — **anonymous**: no member link, no free text, never exported | `exit_feedback` |
| Profile declarations | gender + free-text gender note, pronouns, birth **year** (not date of birth), coarse city, bio, spoken languages, intent, relationship style, age range | `profiles` |
| **Special category (GDPR Art. 9)** | **gender identity** (`gender`, `genderNote`), **sexual orientation** (`attraction`), **religion/belief** (`dealbreakers.faith.practice`), **political opinion** (`dealbreakers.politics.engagement`) | `profiles`, `intake_requests` |
| Questionnaire | five value picks + pace card | `profiles.questionnaire` |
| Photos | re-encoded, **EXIF/GPS-stripped** JPEG + metadata (dimensions, size) | `photos` + storage |
| Match data | daily introduction sets (exposure ledger), interests, matches | `daily_introductions`, `interests`, `matches` |
| Conversation data | conversations + message bodies | `conversations`, `messages` |
| Safety records | blocks, reports, appeals/complaints, moderation markers, audit log | `blocks`, `reports`, `appeals`, `users`, `audit_log` |
| Auth material | session token **hashes** (SHA-256), magic-link **hashes**, passkey public credentials (no secrets) | `sessions`, `magic_links`, `webauthn_credentials` |
| Intake | email, city, declared gender of people without an invite | `intake_requests` |
| Notification prefs | new-match / new-message booleans (opt-in, default off) | `notification_preferences` |
| Push subscriptions | endpoint + device keys + createdAt (metadata; no content) | `push_subscriptions` |

**Precise geolocation is never collected** — city is free-text, coarse, and
self-declared (spec §3). **No behavioural/inferred data** is collected or
derived (spec §4.2: declared-only matching). The exit feedback of the
erasure moment is **anonymous by construction**: the table has no member
column, the reasons are a closed set (no free text can carry sensitive
content), and the rows outlive no one — they inform the product, not a
profile.

## 3. Data subjects

Members (the data subjects themselves), plus intake submitters (people who
have not joined yet). No third-party data is ingested about non-users.

## 4. Lawful basis (Art. 6) and special-category condition (Art. 9)

- **Contract (Art. 6(1)(b)):** core matching, conversation, and account
  machinery — processing necessary to provide the service the member joined.
- **Consent (Art. 6(1)(a)):** anything optional — notification preferences
  (default **off**, per event), web push (opt-in, browser permission +
  explicit toggle), research surveys (future).
- **Special category (Art. 9(2)(a) — explicit consent):** gender identity,
  sexual orientation, faith, and politics are processed **only** on the
  member's explicit, granular, and genuinely optional declaration; declining
  never degrades access to the core service (spec §6.1). Matching treats an
  undeclared special-category preference as *unconstrained* (the M3
  "undeclared rule") — it is never required.
- **Legal obligation / legitimate interest:** safety records retention after
  erasure (Art. 17(3)(e)) and the DSA statement-of-reason duty — documented
  in `docs/retention.md` and `docs/safety.md`.

**No processing for advertising or data sales — ever** (spec §2/§6.1). This
keeps the lawful-bases story clean.

## 5. Necessity & proportionality (data minimisation)

- **Declared-only:** matching uses only what a member explicitly states; no
  profiling, no inferred attraction, no learning from yes/no outcomes.
- **Birth year, not date of birth;** **coarse city, not coordinates.**
- **Photos are re-encoded and EXIF/GPS-stripped on upload** (architecture
  §4) — metadata that could locate or identify is removed before storage.
- **Privacy-floor wire shapes:** introduction/conversation counterparts are
  served behind the same reduced view (zod strips anything a buggy service
  might attach); contracts have **no field** that could carry a block state,
  a score, or a public count (spec §2.2).
- **Secrets hashed at rest:** session/magic-link tokens stored as SHA-256
  hashes; passkey credentials hold no secret material.
- **Ephemeral by default:** conversations archive after 30 days dormant and
  purge after 180 days; secret material expires in hours (retention.md).

## 6. Retention

Published schedule in `docs/retention.md` (intake 12-month ceiling;
conversation 30/180-day windows; safety records retained anonymised under
Art. 17(3)(e); member-driven erasure anonymises and releases the address;
exit feedback retained as anonymous aggregates — reason + day, no member
link).

## 7. Recipients & processors

| Processor | Role | Notes |
| --- | --- | --- |
| Email provider (Brevo or Mailjet — operator picks) | transactional email (magic links, opt-in notifications) | Generic SMTP; EU DPA expected; **no provider SDK** — operator credentials are **[HUMAN]** |
| Photo storage | local Docker volume (default) **or** S3-compatible (e.g. Hetzner Object Storage, EU) | `STORAGE_DRIVER` env; EXIF-stripped bytes only |
| Hosting | self-hosted EU VPS (Hetzner or Scaleway) | Docker Compose + Caddy |
| Browser push service | Web Push delivery (VAPID) | **Opt-in only**; payloads are neutral (`{title, body, url}` — no content, no names); the user's browser vendor operates the push service. Fail-safe: no VAPID keys → no push at all. |

**No analytics SDKs, no third-party trackers, no ad processors, no
age-assurance/ID vendors** (resolved decisions — a future tracker requires
human approval). The DSA single point of contact is the in-app complaint
flow (no external ticket queue).

## 8. International transfers

**EU-only processing and hosting** (spec §6.1) to avoid international-
transfer issues. The push service (browser vendor) and the email provider are
the points to re-check for transfers if an operator picks a non-EU provider
— flagged for the legal review. **[HUMAN]**

## 9. Data-subject rights (implemented)

- **Access/portability (Art. 15/20):** `GET /api/me/export` — full JSON
  export (declarations, photo metadata + bytes, conversations, own reports,
  metadata without secrets).
- **Erasure (Art. 17):** `DELETE /api/me` — revoke, remove, anonymise,
  retain-anonymised (safety records); releases the email address.
- **Rectification:** members edit their bower directly.
- **Objection/withdrawal:** notification prefs and push are opt-in and
  reversible; blocking removes a member from a matcher's world bilaterally.
- Documented workflows + the 72-hour breach procedure are launch-checklist
  items (`docs/launch-checklist.md`).

## 10. Security measures

Session cookies (hashed tokens), passkeys (WebAuthn), magic links with short
TTL, rate limiting (global + per-member via `UserThrottlerGuard`), structured
**redacted** logs (no PII/tokens — P0-7), `private, no-store` cache headers,
EXIF stripping, bilateral-opt-in protocol that removes unsolicited contact,
admin-role-gated moderation with append-only audit.

## 11. Risks & mitigations

| Risk | Mitigation (built) | Residual |
| --- | --- | --- |
| Special-category data leak/misuse | Minimal collection, declared-only, optional, privacy-floor wire shapes, encryption at rest (hosting), redacted logs | Moderate — inherent to a dating product; DPIA/legal review **[HUMAN]** |
| Harassment via the platform | Bilateral opt-in (no unsolicited messages), interest caps, report/block everywhere, human moderation, transparency reports | Low–moderate |
| Doxing / location exposure | Coarse city only, EXIF/GPS stripped, contact details private until both choose to share | Low |
| Data retention over-keeping | Published schedule + expiry jobs + member-driven erasure | Low |
| Push payload exposure on lock screens | Neutral payloads (no content/names), visible-only, opt-in, fail-safe VAPID | Low |
| Third-party exposure | EU-only hosting; email/storage/push are the only processors; no analytics/trackers | Low — re-check operator choices **[HUMAN]** |
| Under-18 access | Self-declared 18+ attestation at every entry point + community enforcement; no third-party age assurance (product decision 2026-12-26 — current systems too susceptible to misuse) | Moderate — attestation-only; revisit if regulation requires verified assurance (spec §6.1/§11) |

## 12. DPIA conclusion & sign-off — [HUMAN]

**Not asserted here.** The following are legal/DPO decisions:

- **[HUMAN]** Whether the vzw's core activity amounts to **large-scale
  processing of special-category data**, triggering a mandatory DPO under
  GDPR Art. 37 (spec §11 item 4). The special-category surface (gender,
  orientation, faith, politics) is real but the service is invite-only and
  small-scale at launch; this is a judgement for counsel.
- **[HUMAN]** DPIA sign-off (who performs it, conclusion, residual-risk
  acceptance).
- **[HUMAN]** DPO Art. 37 opinion.
- **[HUMAN]** Confirmation that the operator's chosen email provider,
  storage, and hosting involve no unlawful international transfer.

This file is complete enough to hand to counsel; it does not replace a
sign-off.