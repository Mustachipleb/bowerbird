# Launch checklist (M6 — TODO P4-4)

Operational + legal checklist for launching Bowerbird. Items marked
**[HUMAN]** cannot be completed by the build agent (legal sign-off, entity
registration, credentials, regulator confirmation) and are tracked in
`TODO.md` §P5. Everything marked **[done]** is implemented in code/docs and
verified by tests. **Nothing here asserts a legal-compliance sign-off** —
this list tells an operator/legal reviewer what must happen before launch.

Legend: **[done]** implemented · **[HUMAN]** human/legal decision required.

---

## 1. Legal entity & governance

- **[HUMAN]** vzw/ASBL statutes registered (Brussels-Capital, bilingual
  nl/fr), with the member-vote conversion clause to cv/coop (spec §6.1/§8.2).
  Legal paperwork is Phase 0 admin, not product scope.
- **[HUMAN]** Governance/member rights made concrete in the statutes before
  the first members join ("co-op is a structure, not a label" — spec §8.2).
- **[HUMAN]** General assembly (sovereign on guidelines + board elections)
  constituted; banking set up.
- **[done]** The public **Funding & Promises** page states the structure,
  funding sources, the §8.1 dues process and guarantees — no payment gating
  (`/nl/funding`, `/fr/funding`, `/en/funding`).

## 2. Data protection (GDPR + Belgian Act of 30 July 2018)

- **[HUMAN]** **DPO question (Art. 37):** whether the core activity amounts
  to large-scale processing of special-category data, triggering a mandatory
  DPO. Inputs: `docs/dpia.md` §12.
- **[HUMAN]** **DPIA sign-off** — performed by counsel; inputs prepared in
  `docs/dpia.md` (processing, special-category data, lawful bases,
  minimisation, retention, EU hosting, processors, risks/mitigations).
- **[HUMAN]** **Records of processing (Art. 30)** review + controller/contact
  details — `docs/records-of-processing.md`.
- **[done]** Lawful bases: contract for core matching; consent for anything
  optional (notifications default off, push opt-in, surveys); explicit
  consent for special-category declarations.
- **[done]** Data minimisation: declared-only matching, birth year (not DOB),
  coarse city (no precise geolocation), EXIF/GPS-stripped photos, hashed
  tokens, privacy-floor wire shapes.
- **[done]** **Retention schedule published** — `docs/retention.md`
  (intake 12-month ceiling; conversation 30/180-day windows; safety records
  retained anonymised; member-driven erasure).
- **[done]** **EU-only processing/hosting** (self-hosted EU VPS).
- **[done]** Data-subject rights implemented: export (`GET /api/me/export`),
  erasure (`DELETE /api/me`), rectification (edit bower), objection/
  withdrawal (opt-in toggles, blocking).
- **[done]** Security: hashed tokens, passkeys, rate limiting, redacted
  structured logs (no PII), `private, no-store` headers, role-gated
  moderation, append-only audit.

### Breach / 72-hour workflow

- **[done]** The machinery to detect and log incidents exists (structured
  redacted logs, audit log). The **written breach-response runbook**
  (roles, APD/GBA notification within 72h, member communication criteria) is
  a **[HUMAN]** deliverable — draft it against `docs/records-of-processing.md`
  and the APD/GBA guidance.
- **[HUMAN]** Register the breach-notification procedure with the APD/GBA
  process; confirm the controller contact.

### Data-subject-rights runbook

- **[done]** The endpoints exist and are tested (export/erasure integration
  tests). The **operator runbook** (how a human verifies identity, handles a
  manual request, responds within the GDPR month) is **[HUMAN]** — document
  it alongside `docs/retention.md`.

## 3. DSA (Regulation (EU) 2022/2065)

- **[done]** Single point of contact: the in-app complaint flow (no third
  party, no external queue) — `docs/safety.md` §6, `/nl/transparency`.
- **[done]** Notice-and-action (report endpoint/form), internal
  complaint-handling (appeals/complaints), statements of reason for
  member-affecting decisions, annual transparency report (aggregate-only
  `GET /api/transparency` + public page).
- **[done]** Art. 25 (dark patterns): the anti-gamification posture is the
  compliance posture — no streaks/FOMO/like-counts/infinite-feed/"liked you";
  stated publicly on the Funding & Promises / safety / guidelines pages.
- **[HUMAN]** **Confirm Belgium's current Digital Services Coordinator (DSC)**
  and enforcement posture at launch (Belgium was late-designating; letter of
  formal notice Dec 2024; the Flemish regulator **VRM** is expected to
  supervise locally-established services). Publish the single point of
  contact once confirmed.
- **[HUMAN]** Art. 27 (recommender systems): legal question whether daily
  introductions count as "recommending information". Regardless, matching
  parameters are documented voluntarily (`docs/architecture.md` §0 M3) and
  matching is declared-only/non-profiled.
- **[done]** Art. 28 (minors): 18+ via self-declared attestation at every
  entry point; no third-party age assurance (product decision 2026-12-26 —
  current systems too susceptible to misuse); revisit if regulation requires
  verified assurance.

## 4. Consumer law (before any dues)

- **[done]** The §8.1 dues process is committed in advance and published on
  the Funding & Promises page (public financials → proposal with rationale +
  legal review → open consultation → member vote → notice period), with the
  guarantees (dues never gate matching; no dues before a successful vote;
  donations always optional).
- **[HUMAN]** **Legal review under Belgian/EU consumer law** (Book VI Code of
  Economic Law; distance-contract rules for digital services) before any dues
  proposal/vote. **No feature may depend on payment.**
- **[HUMAN]** Donation rails + their consumer-law review if/when enabled
  (Stripe integration is a deliberate later step; **no payment integration in
  this build**). Dues amount + any §8.1 proposal/vote/notice: **[HUMAN]**.

## 5. Operations & deployment

- **[HUMAN]** GitHub org/repo, ghcr package ownership, VPS/domain/DNS,
  deploy SSH keys and secrets.
- **[HUMAN]** SMTP provider/domain/credentials (Brevo or Mailjet; EU DPA).
  The app uses generic SMTP — no provider SDK.
- **[HUMAN]** Optional backup storage credentials + restic key.
- **[HUMAN]** Decide/approve any future third-party services (Sentry/
  GlitchTip error tracking, Stripe donations, email provider, age/ID vendor);
  **no code depends on them now.**
- **[done]** VAPID keys for web push are operator-generated and fail-safe
  (unset → no push) — README + `deploy/.env.example`.
- **[done]** Backups + restore drill — `deploy/backup/` (`backup.sh` /
  `restore.sh` / `restore-drill.sh` + README with cron/systemd + restic
  off-site + RPO/RTO); the drill proves backup → restore → app-read locally.
  Off-site bucket/credentials + backup frequency are **[HUMAN]**
  (`deploy/backup/README.md` §6).

## 6. Pre-launch sign-off gate — [HUMAN]

Do **not** launch until each of these has a human sign-off:

1. vzw/ASBL statutes + governance in place (§1).
2. DPIA performed + signed off; DPO question answered (§2).
3. Art. 30 record reviewed; controller/contact details set (§2).
4. Breach/72h runbook + DSR runbook written (§2).
5. DSA DSC/VRM posture confirmed; single point of contact published (§3).
6. Consumer-law review done before any dues (§4).
7. Deployment credentials + backup storage configured (§5).

This checklist is complete enough for legal/operational review; it does not
replace the sign-offs it lists.