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
  ]),
] satisfies RouteConfig;
