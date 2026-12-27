# Bowerbird — Known environment issues (fix later)

Tooling/environment problems found while working in this repo, with the
workaround used in the meantime. Track fixes here so they are not forgotten.

## 1. `pnpm` cannot run on NixOS dev machines (pnpm 12 native binary)

**Symptom.** `corepack pnpm …` fails with:

```
Could not start dynamically linked executable:
/home/agent/.cache/node/corepack/v1/pnpm/12.10.0/pnpm-native
NixOS cannot run dynamically linked executables intended for generic
linux environments out of the box.
```

`packageManager` pins `pnpm@12.10.0`, whose npm distribution ships a
Rust-compiled native binary (generic `linux-x64` ELF) that the NixOS stub
loader refuses. This is the same class of problem that made the e2e suite
use a pinned geckodriver + runner Firefox instead of downloaded browsers
(see `TODO.md` P0-8 note).

**Impact.** Every `pnpm …` script in the root/workspace is unusable as
written: `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`,
`pnpm i18n:check`, `pnpm -r …`, `pnpm --filter …`.

**Workaround used (2026-12-27).** The workspace `node_modules` tree is
already installed, so run the tool binaries directly from
`apps/web/node_modules/.bin` (and the analogous paths in other packages),
e.g.:

- lint: `cd apps/web && ./node_modules/.bin/eslint .`
- typecheck: `cd apps/web && ./node_modules/.bin/react-router typegen && ./node_modules/.bin/tsc`
- unit tests: `cd apps/web && ./node_modules/.bin/vitest run`
- build: `cd apps/web && ./node_modules/.bin/react-router build`
- i18n parity: `node apps/web/scripts/check-i18n-parity.mjs`
- CSP proof: `node apps/web/scripts/csp.mjs`

**Possible fixes (pick one later).**

- Use a NixOS-built pnpm (e.g. `nix profile install nixpkgs#pnpm` or the
  flake's devShell) so the ELF is linked against the Nix store; keep
  `packageManager` as is.
- Or switch the repo to the pure-JS pnpm distribution for NixOS users
  (older pnpm major, or `pnpm`'s JS build if/when it is published), or
  document `npm`/`corepack --use-node-version` alternatives.
- Or add a `flake.nix` devShell entry (the repo already has a
  `flake.nix`) that provides a working pnpm.

## 2. `python3` is not available

Minor: helper scripts must be Node (as the repo already is) — noted only so
nobody expects `python3` on these machines.