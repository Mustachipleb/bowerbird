# Retention schedule (M5 — TODO P3-4)

What Bowerbird keeps, for how long, and why. The posture is privacy by
expiry: secret material dies almost immediately, records die on a published
schedule, and deletion is member-driven and anonymising. Every mechanism
below is code, not a promise on a napkin — the file names are the source of
truth.

## Secret material (expires in hours)

| Data | Retention | Mechanism |
| --- | --- | --- |
| Sessions (SHA-256 token hashes) | until expiry, purged nightly 03:00 UTC | `housekeeping.service.ts` — `purge-expired-auth-material` |
| Magic-link hashes | expiry + 24h debug window, then nightly purge; **also purged immediately on account erasure** (they carry the member's address) | same job; erasure deletes them in `export.service.ts` |

Passkey credentials hold no secrets (public keys are public by design) —
they live as long as the account and are deleted on erasure.

## Records (published ceilings)

| Data | Retention | Mechanism |
| --- | --- | --- |
| Intake submissions (email, city, declared gender — special category) | **12 months** from submission, regardless of decision status | `housekeeping.service.ts` — `purge-stale-intake` nightly 03:30 UTC (`INTAKE_RETENTION_DAYS = 365`) |
| Interests | round history: kept; an expired round reads as a neutral "closed" outcome, never as a rejection | lazy at read time (`interests.service.ts`); the sender's outgoing interests are removed on erasure |
| Daily introduction sets (the exposure ledger) | kept — "how often was a candidate shown" is the fair-exposure scheduler's only input | `daily-sets.service.ts`; the member's own viewer rows are removed on erasure |
| Invites | kept as anonymous vouching history; erasure nulls the member references (the code itself carries no identity) | `export.service.ts` |
| Conversations + messages | **30 days** dormant → archived (retrievable, restorable); **180 days** after archive → purged (messages cascade) | pg-boss `conversation-jobs.service.ts` (`CONVERSATION_ARCHIVE_AFTER_DAYS` / `CONVERSATION_RETENTION_DAYS`, contracts) |
| Photos (metadata + stored artifact) | account lifetime; erasure deletes the artifact first, then the row — a storage outage aborts the erasure retry-safely instead of orphaning bytes | `export.service.ts` |
| Profiles (all declarations, special category included) | account lifetime; the row is deleted on erasure | `export.service.ts` |

**Intake ceiling — the documented choice:** intake submissions exist for
cohort review (spec §3.1). Once a decision is communicated by email the
purpose is served, and the rows carry email + city + declared gender, so
they get a hard 12-month ceiling rather than an open lifetime. 365 days is
generous enough to re-check a decision and short enough that stale
special-category data cannot accumulate.

## Safety records (retained, anonymised)

Blocks, reports, appeals/complaints and the audit log are **retained after
account erasure** — GDPR Art. 17(3)(e) (legal claims / safety of others)
and the DSA Art. 17 statement-of-reason duty. After erasure the user ids
they reference point at an anonymised row: the safety history survives, the
person does not. See `docs/safety.md` §7 for the complete audit list.

Moderation markers (suspension/ban timestamps) stay on the anonymised row
for the same reason — a ban must not evaporate with the account.

## Member-driven erasure (GDPR Art. 17 — `DELETE /api/me`)

Irreversible from the member's side; the response is a bare 204 and every
later call with the same session is a plain 401:

1. **Revoke** — session rows and passkey rows are deleted; session
   validation also refuses erased members, so revocation holds regardless.
2. **Remove** — photo artifacts (storage first; see above) + rows, the
   profile row, notification preferences, push subscriptions (device
   credentials), outstanding magic links, the
   member's outgoing interests and their introduction history.
3. **Anonymise** — the email becomes `erased:<userId>@erased.invalid`, which
   **releases the original address**: re-registration with it works (the
   unique key no longer holds it). The row keeps a soft-deleted marker
   (`deleted_at`) and, if any, its moderation markers.
4. **Retain anonymised** — the safety records above.

Joint content is the one honest exception: a match/conversation belongs to
both members, so the counterpart's copy is theirs to keep. The erased
member's messages fall out with the conversation retention schedule
(30d dormant → 180d archived → purged), and **no surface can render the
erased member** — every cross-member read drops them (the ghost rule,
`member-directory.service.ts`).

## Export (GDPR Art. 15/20 — `GET /api/me/export`)

Everything the product holds about the member, as downloadable JSON:
account metadata, the full bower (declarations, questionnaire,
dealbreakers), photo metadata **and the stored bytes** (base64 — the
re-encoded, EXIF-stripped output), passkey metadata without secrets, push
subscription metadata without keys, own
invites, own conversations with the shared threads (counterparts behind the
same privacy floor as introductions), own reports, notification
preferences. Rate-limited (3/hour per member).

The resting marker (`users.resting_until` + `users.resting_indefinitely`,
IDEAS.MD idea 6) travels in the export as `account.restingUntil` +
`account.restingIndefinitely` — a member-set timestamp or boolean (fixed
periods or the open-ended pause; cleared on resume or erasure). No rest
history or counter is ever stored, so there is nothing else to retain:
the marker is the whole record.

## Exit feedback (anonymous aggregates)

The optional "why are you leaving?" at the erasure moment
(`exit_feedback`, product decision 2026-12-28) stores **one anonymous row
per selected reason per departure** — a reason key from the closed set and
the day. No member link, no session reference, no free text: the rows say
nothing about any person and are never exported or joined. They are
retained for as long as the product exists (they are the product's
learning, not anyone's record), and skipping the question stores nothing.

Web push subscriptions (M6) hold no content and expire on their own: the
push service's 404/410 answers delete them on sight, unsubscribing deletes
them, and account erasure removes every row. Nothing about push payloads
is ever stored server-side.