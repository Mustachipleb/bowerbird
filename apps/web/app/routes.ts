import { type RouteConfig, index, route } from "@react-router/dev/routes";

export default [
  index("routes/home.tsx"),
  route("/:lang", "routes/$lang.tsx", [
    index("routes/$lang.index.tsx"),
    route("invite", "routes/$lang.invite.tsx"),
    route("join", "routes/$lang.join.tsx"),
    route("check-email", "routes/$lang.check-email.tsx"),
    route("magic-link-error", "routes/$lang.magic-link-error.tsx"),
    route("account", "routes/$lang.account.tsx"),
    route("bower", "routes/$lang.bower.tsx"),
    route("introductions", "routes/$lang.introductions.tsx"),
    // Public transparency page (DSA Art. 15) — aggregates only.
    route("transparency", "routes/$lang.transparency.tsx"),
    // Public Funding & Promises / safety / community-guidelines pages
    // (spec §8, §6 — live from day one; no session required).
    // Illustrated "How introductions work" (character pass P6-3).
    route("how-it-works", "routes/$lang.how-it-works.tsx"),
    route("funding", "routes/$lang.funding.tsx"),
    route("safety", "routes/$lang.safety.tsx"),
    route("guidelines", "routes/$lang.guidelines.tsx"),
    // Admin moderation surface (role-gated; the API guard is the truth).
    route("admin", "routes/$lang.admin.tsx"),
    route("conversations", "routes/$lang.conversations.tsx"),
    // Static before dynamic: "archived" outranks ":id" (React Router ranks
    // static segments higher anyway — the order documents the intent).
    route("conversations/archived", "routes/$lang.conversations.archived.tsx"),
    route("conversations/:id", "routes/$lang.conversation.tsx"),
  ]),
] satisfies RouteConfig;
