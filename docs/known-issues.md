# Bowerbird — Known environment issues

Tooling/environment problems found while working in this repo, with the
workaround used in the meantime. Track fixes here so they are not forgotten.

## 1. `pnpm` cannot run on NixOS dev machines (pnpm 12 native binary) — RESOLVED via dev shell

**Symptom.** `corepack pnpm …` fails with:

```
Could not start dynamically linked executable:
/home/agent/.cache/node/corepack/v1/pnpm/12.10.0/pnpm-native
NixOS cannot run dynamically linked executables intended for generic
linux environments out of the box.
```

pnpm 12's npm distribution ships a Rust-compiled native binary (generic
`linux-x64` ELF) that the NixOS stub loader refuses. (Seen first with the
then-pinned `pnpm@12.10.0`; the problem class applies to any pnpm 12 npm
distribution.) This is the same class of problem that made the e2e suite
use a pinned geckodriver + runner Firefox instead of downloaded browsers
(see `TODO.md` P0-8 note).

**Fix (2026-12-27, verified).** Use the flake dev shell, which provides a
Nix-store-linked pnpm:

```bash
nix develop -c bash -lc '<command>'   # non-interactive (agent shell calls)
nix develop                           # interactive terminal
```

The dev shell supplies `pnpm` 12.31.0 — packaged by `flake.nix` (`mkPnpm`)
from pnpm's official **static musl** standalone build (fully static ELF, no
PT_INTERP, so it runs on NixOS with no glibc/patchelf trickery; nixpkgs' own
pnpm lags at 12.9.0, which carries a security issue) — plus Node v24 and
version-matched `chromium` / `chromedriver` 159.0.8154.112. The repo is
aligned on `pnpm@12.31.0` everywhere (`package.json`, both Dockerfiles, CI,
`flake.nix`); bump all together. `.npmrc` keeps
`manage-package-manager-versions=false` so pnpm never auto-downloads the
*dynamic* standalone binary (the one NixOS refuses to run). See `AGENTS.md`
for the full rule.

**Workaround (only if nix is unavailable).** The workspace `node_modules`
tree is already installed, so tool binaries can be run directly from
`apps/web/node_modules/.bin` (and analogous paths in other packages), e.g.:

- lint: `cd apps/web && ./node_modules/.bin/eslint .`
- typecheck: `cd apps/web && ./node_modules/.bin/react-router typegen && ./node_modules/.bin/tsc`
- unit tests: `cd apps/web && ./node_modules/.bin/vitest run`
- build: `cd apps/web && ./node_modules/.bin/react-router build`
- i18n parity: `node apps/web/scripts/check-i18n-parity.mjs`
- CSP proof: `node apps/web/scripts/csp.mjs`

## 2. `python3` is not available

Minor: helper scripts must be Node (as the repo already is) — noted only so
nobody expects `python3` on these machines.