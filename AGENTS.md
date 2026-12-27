# AGENTS.md — Bowerbird

## Environment: NixOS dev machines — ALWAYS use the flake dev shell

This machine is NixOS. `pnpm` and `corepack pnpm` **cannot run** here: pnpm
12's npm distribution ships a generic-linux native binary that NixOS's stub
loader refuses ("Could not start dynamically linked executable …
pnpm-native"). Do not retry, debug, or reinstall it — the fix is the dev
shell, which provides a Nix-store-linked pnpm.

**Rule: every `pnpm`, `node`, and browser command goes through the dev shell.**

Each agent shell call is a fresh bash — entering `nix develop` interactively
does NOT persist across calls. Use the self-contained form every time:

```bash
nix develop -c bash -lc 'pnpm --filter @bowerbird/web build'
```

(If you are in an interactive terminal, plain `nix develop` is fine.)

What the dev shell provides (verified working):

- `pnpm` 12.31.0 — workspace-aware; packaged by `flake.nix` (`mkPnpm`) from
  pnpm's official **static musl** standalone build (nixpkgs' pnpm lags at
  12.9.0, which carries a security issue).
- Node v24, plus `chromium` / `chromedriver` 159.0.8154.112 — version-matched
  by construction from the same pinned nixpkgs. Headless chromium and full
  chromedriver W3C sessions work (use `--no-sandbox`).

First `nix develop` on a cold machine fetches closures from cache (can take
a few minutes); subsequent ones are fast.

**Versions are aligned on pnpm 12.31.0 — keep them that way:**
`package.json` (`packageManager`), both Dockerfiles (`corepack prepare`),
CI (`pnpm/action-setup` reads the `packageManager` field), and the flake's
`mkPnpm` package are all on **12.31.0**. Bump them together: `package.json`,
both Dockerfiles, and `flake.nix` (`pnpmVersion` + the per-arch tarball
hashes). `.npmrc` still sets `manage-package-manager-versions=false`, so
pnpm never auto-downloads the *dynamic* standalone build (the one NixOS
refuses to run) — that setting must stay.