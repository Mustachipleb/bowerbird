{
  description = "Bowerbird — development environment (Node LTS + pnpm)";

  inputs.nixpkgs.url = "github:NixOS/nixpkgs/nixpkgs-unstable";

  outputs =
    { self, nixpkgs }:
    let
      systems = [
        "x86_64-linux"
        "aarch64-linux"
      ];
      forAllSystems = f: nixpkgs.lib.genAttrs systems (system: f nixpkgs.legacyPackages.${system} system);

      # nixpkgs' pnpm lags npm releases (12.9.0 while 12.31.0 is out, as of
      # 2026-12), and old pnpm minors carry security issues — so package the
      # official standalone build directly instead of using nixpkgs' pnpm.
      # pnpm publishes musl targets as fully static ELF binaries (no PT_INTERP
      # segment), which run on NixOS as-is: no glibc linking, no patchelf, and
      # none of the stub-loader problems the npm/corepack distribution has
      # (its generic-linux dynamic ELFs are refused by NixOS — see
      # docs/known-issues.md #1).
      pnpmVersion = "12.31.0";
      mkPnpm =
        system: pkgs:
        let
          targets = {
            "x86_64-linux" = {
              name = "linux-x64-musl";
              hash = "sha256-2P7Cr5WunzpjtW5AI0HkkJgmZs52ktIh8tUef8Czo2E=";
            };
            "aarch64-linux" = {
              name = "linux-arm64-musl";
              hash = "sha256-J8LwyyjrqBystCE96md3PKUhIiQF52s1W913kTP1Sec=";
            };
          };
          target = targets.${system};
        in
        pkgs.stdenv.mkDerivation {
          pname = "pnpm";
          version = pnpmVersion;
          src = pkgs.fetchurl {
            url = "https://registry.npmjs.org/@pnpm/exe.${target.name}/-/exe.${target.name}-${pnpmVersion}.tgz";
            hash = target.hash;
          };
          sourceRoot = "package";
          dontBuild = true;
          nativeBuildInputs = [ pkgs.makeWrapper ];
          installPhase = ''
            runHook preInstall
            install -Dm755 pnpm -t "$out/bin"
            ln -s "$out/bin/pnpm" "$out/bin/pn"
            makeWrapper "$out/bin/pnpm" "$out/bin/pnpx" --add-flag "dlx"
            ln -s "$out/bin/pnpx" "$out/bin/pnx"
            runHook postInstall
          '';
          meta = {
            description = "Fast, disk space efficient package manager (official static musl standalone build)";
            homepage = "https://pnpm.io/";
            license = pkgs.lib.licenses.mit;
            platforms = [
              "x86_64-linux"
              "aarch64-linux"
            ];
            mainProgram = "pnpm";
          };
        };
    in
    {
      devShells = forAllSystems (
        pkgs: system: {
          default = pkgs.mkShell {
            packages = with pkgs; [
              nodejs_24
              (mkPnpm system pkgs)
              # The e2e browser pair. The committed suite drives Firefox via
              # geckodriver (nix-built, system channel or CI); chromium +
              # chromedriver from the SAME pinned nixpkgs give that W3C
              # journey a second real-browser backend, version-matched by
              # construction (chromedriver requires an exact browser match).
              chromium
              chromedriver
            ];

            shellHook = # sh
              ''
                echo "bowerbird dev shell — node $(node --version), pnpm $(pnpm --version)"
                echo "e2e browsers: chromium $(chromium --version 2>/dev/null | grep -oE '[0-9.]+') / $(chromedriver --version 2>/dev/null | grep -oE '[0-9.]+' | head -1)"
                echo "next: pnpm install && pnpm dev:api / pnpm dev:web"
              '';
          };
        }
      );
    };
}
