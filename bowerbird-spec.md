# Bowerbird — Vision & Product Spec

**Version:** 0.5 (draft for discussion)
**Date:** 2026-12-26
**Status:** Pre-build. Launch country: Belgium.

---

## 1. Vision

Bowerbird is a dating platform where courtship is an act of care, not extraction. Bowerbirds build and decorate bowers — deliberate, crafted courtship spaces — and that is the model: slow, intentional, mutual. The platform is designed to be *finished with*: when someone finds what they're looking for, or decides they're content without it, Bowerbird has succeeded and steps out of the way.

Bowerbird exists in opposition to the monetisation and gamification of dating by incumbent apps (Tinder, Hinge, et al.): no swipe economy, no engagement extraction, no desirability ranking, no pay-to-win. It aims to be a respectful place for all genders, with equal chances, deliberately designed against the toxic dynamics of existing apps.

---

## 2. Core principles (hard design constraints)

These are constraints, not aspirations. Any feature that violates one of them does not ship.

1. **Bilateral interest, no public rejection.** Interest is only ever expressed as "yes." A match requires both people to say yes. Nobody is visibly "passed over" — non-matches are silent for everyone involved.
2. **No public metrics.** No like counts, match counts, rankings, scores, or leaderboards. No profile is ranked against another.
3. **No engineered urgency.** No streaks, no FOMO notifications, no "X just liked you" bait, no scarcity timers. Notifications are rare and user-controlled.
4. **Depth over volume.** Few, intentional interactions. Profiles are built over time, not optimised for a first-glance photo gallery.
5. **The app is designed to end.** No infinite feed, no re-engagement loops. Success is measured by real connections made — including the ones that end with uninstalling.
6. **Funding is severed from user behaviour.** Co-op/non-profit funded. No ads, no data sales, no pay-to-win, ever.

---

## 3. Users & launch

- **Invite-only national beta.** Belgium to start. Invite-only protects culture at small scale and solves the cold-start problem. At ~11.7M inhabitants, a national launch is a manageable community — but Flanders, Wallonia, and Brussels have distinct language and media ecosystems, so community seeding may need to work region-by-region within the country.
- **Invites are never purchasable** — see §3.1 for the invite supply policy.
- **18+ only.**
- **Onboarding captures:**
  - Inclusive identity: gender options (presets + free text), pronouns, orientation.
  - Intent declaration: relationship, friends, open-ended — stated non-judgementally.
  - Light identity verification (framed as a trust feature, not a badge hierarchy — verified or not, no public score).
  - Self-declared city/region. Location stays coarse: no precise geolocation, ever.
- **Languages (decided):** Dutch, French, and English at launch; German deferred until the community asks. The UI ships with i18n architecture from day one; community guidelines, support, and safety resources must be available in all three languages, and guidelines co-creation happens per language community, not in translation.

### 3.1 Invite supply policy (decided)

Invites are a **responsibility, not a reward**: never purchasable, never tied to engagement, never counted or ranked publicly.

- **Genesis cohort:** founders directly invite 100–200 people — gender-balanced, spread across the nl/fr/en language groups, concentrated in 2–3 seed cities for local match density. The beta remains national in scope; seeding is concentrated so matches are actually possible.
- **Standing allocation:** every member in good standing gets **2 invites per month**, banked up to a cap of 5. Replenished by time and standing only — not by activity, likes, or contribution.
- **Vouching:** each invite is single-use and bound to the inviter, recorded for trust & safety only and never displayed publicly. If an invitee is banned for serious abuse, the inviter's budget can be paused.
- **Curated intake:** people without an invite can submit an interest form. There is **no waitlist position and no queue number**. Cohort selection follows published criteria and, to maintain gender balance, **prioritises under-represented cohorts during rebalancing** — men may wait longer. This is transparent and deliberate.
- **Growth gates:** each new wave opens only after a health review: safety survey, gender balance, moderation load, match density. Out of range → pause and rebalance. Growth is gated by community health, not demand.
- **Validity:** single-use codes are valid 30 days; no nagging reminders, no countdowns.

---

## 4. The product

### 4.1 Tending your bower (profile)

- The profile is built up over weeks in sections — values, stories, what you're actually looking for — not a one-time optimised upload.
- Pacing is gentle and never scored. There is no "profile completeness" metric and no completion pressure.
- The bower metaphor is structural: what you build here is craft, not an audition.

### 4.2 Matching signals (decided)

**Stance: declared-only matching.** Only what members explicitly state is used. No behavioural profiling, no inferred attraction models, no learning from yes/no outcomes — receiving interest never boosts exposure. (This also satisfies the spirit of DSA Art. 27.)

**Layer 1 — Eligibility (hard filters, mutual).** Orientation/gender compatibility, intent (relationship/friends/open-ended), relationship style where stated, mutual age ranges, coarse location and language, mutual dealbreakers, safety history. Both people's constraints must pass.

**Layer 2 — Alignment** — the operational definition of "values, intent, pace". Onboarding uses a **deeper structured questionnaire**: members select their top values from a curated set (~15–20) and declare structured dealbreakers (children, smoking, religion, politics, relationship style, etc.) up front. A **pace card** (meeting pace, messaging rhythm, date style) is declared alongside. Interest prompts remain conversation fuel and a soft tiebreaker — never a compatibility score.

- *Anti-gamification guardrails:* no compatibility percentage, no completion score or progress bar, no badging. Questions are declarations — what matters, what is a hard no — not a scored quiz.

**Layer 3 — Fair exposure** — the equal-chances mechanism.

- **Weekly show budget:** eligible members are scheduled into daily sets roughly evenly — under-shown profiles first, new members prioritised for exposure. This is scheduling, not desirability.
- **Banded randomisation:** candidates are bucketed by alignment band and randomised within the band — never sorted by popularity or engagement.
- **No positive feedback loop:** yes/no only prevents repeats and handles safety. No "likes boost".
- **Explained introductions:** every suggestion says why — shared intent, shared value, same language, distance band.

**Controls:** all preferences explicit and editable; no inferred tastes.

### 4.3 Daily introductions (Phase 1 / MVP)

- A small, curated set of **3–5 people each day** — a handful, not a deck — each with its "why you're seeing them".
- **At most one outgoing interest per day**: one "yes" or none. Interest is only ever "yes".
- Compatibility is based on values, intent, and pace (see §4.2) — **not** desirability ranking.
- **Match or silence:** if both say yes, you match. If not, nothing is revealed to either side. Closure exists ("no match this round") without exposing who declined.

### 4.4 Interest spaces (Phase 2)

- Small, moderated topic rooms (hobbies, values, etc.) where people meet through conversation first.
- Same principles apply: no metrics, no ranking, no ads.
- Only introduced when there is enough critical mass per region for them to be genuinely good — not because a roadmap said so.

### 4.5 Conversation

- Matched conversations open with shared prompts (scaffolds, not small talk).
- No read receipts. No online status.
- **Graceful close:** a one-tap, kind, templated ending instead of ghosting.
- Dormant conversations archive gently after long silence — cleanup, not punishment.

### 4.6 Meeting safely

- Optional low-pressure first-meet suggestions: public venues, activity ideas.
- Built-in safety resources.
- Contact details stay private until both people choose to share them.

---

## 5. Structural fairness ("equal chances")

- Bilateral opt-in removes the unsolicited-message dynamic that makes apps feel unsafe for many women and non-binary people.
- Interest caps reduce harassment volume.
- No ranking means no desirability hierarchy; fair-exposure scheduling (§4.2) gives every eligible member comparable visibility.
- Community gender balance is a tracked, published metric. The design assumes the imbalance on incumbent apps is partly an artefact of swipe dynamics and works structurally against it.

---

## 6. Safety & moderation

- Verification, report/block everywhere, human moderation funded by the co-op.
- Published transparency reports (moderation volume, response times, outcomes).
- Community guidelines co-created with members, not imposed.

### 6.1 Belgium compliance ("the whole shebang")

**Data protection — GDPR + the Belgian Act of 30 July 2018** (secondary data-protection legislation). Regulator: the APD/GBA (Gegevensbeschermingsautoriteit / Autorité de la protection des données), one of Europe's more active DPAs.

- **Special-category data:** disclosed gender identity and sexual orientation are Art. 9 special-category data. The lawful basis must be explicit, granular, and genuinely optional where possible; declining must never degrade access to the core service.
- **DPIA:** a data-protection impact assessment is strongly indicated (dating data + location + verification = high risk to rights and freedoms). Treat it as a Phase 0 deliverable, not an afterthought.
- **DPO question:** if the co-op's core activity amounts to large-scale processing of special-category data, a DPO may be mandatory (Art. 37). Get a legal opinion early.
- **Lawful bases:** contract for core matching; consent for anything optional (e.g. research surveys). No processing for advertising or data sales — ever (already a core principle, and it keeps the lawful-bases story clean).
- **Data minimisation & retention:** a published retention schedule; ephemeral-by-default conversation data; verification vendors act as processors under contract and must not cause ID documents to be retained.
- **Hosting:** EU-only processing and hosting to avoid international-transfer issues.
- **Rights & incidents:** 72-hour breach notification, documented data-subject-rights workflows, records of processing (Art. 30).

**EU Digital Services Act (Regulation (EU) 2022/2065).** Bowerbird is an intermediary service; the DSA applies regardless of size, though some obligations scale down for micro and small providers.

- **Required machinery:** single point of contact, notice-and-action mechanism, internal complaint-handling, statements of reason for content decisions, annual transparency report — which folds naturally into the Funding & Promises / transparency page.
- **Art. 25 (dark patterns):** the DSA prohibits interface designs that deceive or manipulate users. Bowerbird's anti-gamification principles are not just ethics here — they are the compliance posture. Say so publicly.
- **Art. 27 (recommender systems):** whether daily-introduction matching counts as "recommending information" is a legal question for Phase 0. Regardless, Bowerbird should voluntarily document its matching parameters and offer a non-profiled option — transparency is a principle anyway, and it future-proofs the service.
- **Art. 28 (minors):** Bowerbird is 18+, enforced by self-declared age attestation at registration and at every entry point. Third-party age assurance is deliberately not used for now — product decision 2026-12-26, on the grounds that current age-verification systems are too susceptible to misuse and security concerns; revisit if regulation ever requires verified assurance (see `docs/architecture.md` §9.3).
- **Enforcement:** Belgium was late designating its Digital Services Coordinator (the Commission sent a letter of formal notice in Dec 2024). Confirm the current DSC at launch; the Flemish Regulator for the Media (VRM) is expected to take a supervisory role for locally-established services.

**Minors context (Belgium, as of Dec 2026).** There is no federal Belgian law restricting minors' access to social media. Flanders has an approved *draft* decree (2026) setting a minimum age of 13 for certain platforms deemed harmful to minors, enforced via the DSA framework; the regional media decrees (Flemish, French Community, German-speaking) impose age-verification duties on video-sharing platforms, which Bowerbird is not. None of this binds a 18+ dating service today, but the direction of travel is "platforms are responsible" — Bowerbird's attestation-based 18+ posture is a deliberate starting point, to be revisited as the regulatory picture firms up.

**Consumer law (relevant when dues are introduced).** Any future membership fee falls under Belgian/EU consumer rules: Book VI of the Code of Economic Law (unfair terms) and distance-contract rules for digital services. The dues process (§8.1) therefore includes a mandatory legal review before any member vote.

**Legal form (decided — kept light for now):** Bowerbird will launch as a **vzw/ASBL** (non-profit association) — cheap, no notary, member-governed, donations-friendly — with a statutes clause allowing conversion to a **cv/coop** (member-owned cooperative) by member vote if and when the §8.1 dues process is exercised. Brussels-Capital registration so the entity is bilingual (nl/fr). Full governance paperwork is Phase 0 admin, not product scope.

---

## 7. Anti-patterns (explicit non-goals)

Ads · data sales · pay-to-boost · premium tiers affecting matching · streaks · like counts · infinite scroll · "who liked you" paywalls · read receipts · online status · purchasable invites.

---

## 8. Funding & promises

- **Structure:** vzw/ASBL non-profit, with a member-vote conversion path to a cv/coop (§6.1, §8.2). Current funding: founding team + donations.
- **Funding & Promises page, live from day one:** current funding sources, monthly costs, and the written plan for how dues would ever be introduced.

### 8.1 Dues process (committed now; the number is decided later, through this process)

Membership dues are **deferred** until a user base exists. To keep that fair and transparent, the *process* for any future dues decision is committed in advance:

1. **Public financials**, published monthly: costs, donations, runway.
2. **A dues proposal** can only be made with published rationale and the financials that motivate it, and must include a legal review under Belgian/EU consumer law (Book VI Code of Economic Law; distance-contract rules for digital services).
3. **Open consultation period** for all members (e.g. 30 days).
4. **Member vote** with a defined supermajority (e.g. two-thirds).
5. **Notice period** (e.g. 90 days) before any change takes effect.

**Guarantees, published alongside the process:**

- Dues never unlock, speed up, or influence matching in any way. Every feature is free and equal regardless of payment status.
- No dues before the first successful vote. A failed vote means no dues without a new proposal and a new vote.
- Donations are always optional and never gate features or matching.

### 8.2 Governance

Bowerbird will be a **vzw/ASBL** (see §6.1), governed by a general assembly of members that is sovereign on guidelines and board elections. Before the first members join, the statutes should make membership rights concrete so that "co-op" is a structure, not a label. Legal paperwork is Phase 0 admin, not product scope.

---

## 9. Roadmap

| Phase | Contents |
|---|---|
| **Phase 0** | Spec finalised; legal form decided (vzw → cv conversion clause); language strategy decided (nl/fr/en); invite policy decided (§3.1); matching signals decided (§4.2); remaining: statutes & governance details, legal review (GDPR/DPIA, DSA, consumer law), verification & age-assurance design. |
| **Phase 1** | Invite-only national beta: daily introductions, donation-funded, Funding & Promises page live. |
| **Phase 2** | Interest spaces; dues decision process exercised via §8.1 only if/when needed. |

Growth comes from members telling members, never from engagement mechanics.

---

## 10. Success metrics (deliberately not DAU/engagement)

- Survey-reported safety and respect.
- Graceful-closure rate vs. ghosting.
- Community gender balance (published).
- Moderation response time and member satisfaction with moderation.
- Connections that lead to uninstalls — the platform's most honest success signal.

---

## 11. Open items

1. **Statutes & governance details** — Phase 0 admin; must be fixed before the first members join (§6.1, §8.2).
2. **Dues number** — deliberately deferred; decided via the §8.1 process.
3. ~~**Verification & age assurance**~~ — decided 2026-12-26: no third-party age assurance for now (current systems too susceptible to misuse and security concerns); 18+ via self-declared attestation plus community enforcement (§6). Revisit if regulation requires verified assurance. See `docs/architecture.md` §9.3.
4. **DPO question** — whether the vzw's core activity qualifies as large-scale processing of special-category data, triggering a mandatory DPO under GDPR Art. 37.
5. **DSA coordinator status** — confirm Belgium's current DSC and enforcement posture at launch (Belgium was late-designating; letter of formal notice Dec 2024; the Flemish regulator VRM is expected to supervise locally-established services).
