# Safety model — blocks & reports (M5)

This documents the trust & safety model implemented in `apps/api` (trust
module), `apps/web` (SafetyMenu/TrustSection) and `packages/contracts`
(`trust.ts`). It answers the question the TODO asks explicitly: **blocking
never reveals who blocked whom, and reporting never reveals the reporter**
— and it says *why the design makes that structurally true*, not just
promised.

## 1. Blocking: bilateral hiding, graceful absence

A block is one row (`blocks.blocker_id`, `blocks.blocked_id`). Its
consequences are **symmetric** — the pair disappears from each other's
world in every direction:

| Surface | Behaviour |
| --- | --- |
| Daily introductions | The blocked candidate is excluded at generation (blocked-set gate) **and** dropped at read time if the block came after generation (`DailySetsService.getTodaySet`). |
| Interests ("yes") | A blocked pair can never say yes: the round refuses with the *same generic 404* as "not in your set". A match can never form (`InterestsService`, step 1b). |
| Conversations | Blocking closes the pair's conversation for both sides — with **the same neutral template** a member-tapped close uses. There is deliberately no "blocked" template, so nothing can leak through the close. Sends after the close (or in the race window before it) are refused with the generic 409. |
| Member directory | Not applicable — blocks hide pairs, not members; suspension/ban (below) is the directory-level exclusion. |

**The leak analysis.** For the block to leak, some wire shape would have to
distinguish "gone because blocked" from "gone for another reason". It
cannot:

- The contracts have **no field** that could carry a block state — there is
  no `blockedYou`, no `blockCount`, no reason. The graceful absence *is*
  the protocol.
- Every failure the blocked member can provoke (interest, send) shares the
  **identical envelope** with every other failure of that kind (one 404 for
  "not in your set", one 409 for "not active"). Enumeration is impossible
  because there is nothing to enumerate against.
- The conversation close is byte-identical to a member-initiated close —
  same status, same `closeTemplateKey: "graceful"`, no `closedBy`.
- Unblocking does **not** resurrect anything: a conversation closed by a
  block stays closed (an ending is an ending). Restoring is a member
  action; unblock is not one.

## 2. Reporting: internal by construction (DSA Art. 16)

A report (`reports`) is notice-and-action: it exists to bring content to a
moderator, not to inform either party.

- The reported member **never sees** the report: no endpoint returns
  another member's reports; `GET /me/reports` is strictly self-scoped
  (integration-tested), and the admin queue (`moderationReportSchema`) is
  an internal, role-guarded shape that never reaches member surfaces.
- The reporter's identity **never crosses** to the reported member — not in
  the wire, not in a notification, not in an audit trail the member can
  read (the audit log is admin-internal).
- **No public counts, ever.** `reportSchema` (the only member-facing shape)
  carries `status`, `resolution` and `statementOfReason` — the wire
  shapes that exist cannot carry a count or a badge (spec §2.2). The
  transparency page (M5, P3-3) publishes aggregates only.
- Rate limit: 5 reports per member per hour (`@Throttle` on
  `POST /me/reports`, tracked per *session* via `UserThrottlerGuard`, so a
  NAT'd household can't exhaust another member's budget). Abuse of the
  reporting flow is itself abuse.
- Self-reports are rejected (400); unknown/erased targets share one generic
  404 with every other "not available" envelope.

**Statements of reason (DSA Art. 17).** Every moderation action that
affects a member (warning/suspension/ban) requires a statement, stored on
the report (`statementOfReason`) and shown to the affected member on their
own report view. `dismiss` and the invite-budget toggles need none.

## 3. Suspension & ban

`suspended_at`/`banned_at` are timestamps, not flags (the record keeps
WHEN; revoking clears the marker). Suspended/banned members are excluded
from eligibility (`loadDeclarations`) and from receiving interest, and —
through the shared ghost rule — their rows drop from match lists and
conversation counterparts exactly like erased members: a ban never
surfaces as a leak or a badge. Session validation refuses them (M5).

## 4. Audit

Every safety action writes the append-only `audit_log`
(`block_created`, `block_removed`, `report_filed`; moderation actions land
with the admin queue in P3-3). Block entries carry **no reason** — blocks
require none — and idempotent re-blocks write nothing (one row, one
entry).

## 5. UI surface

One component (`SafetyMenu`) carries the model everywhere a member
appears — introduction cards and the conversation view — behind a quiet
disclosure (never pushed, per spec §2). Confirmations are inline; the
block confirmation states the consequences (including "they are never
told"), the report confirmation states the privacy model. The account
page's trust section lists **only the member's own** reports with their
status and statement of reason.