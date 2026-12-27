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
      forAllSystems = f: nixpkgs.lib.genAttrs systems (system: f nixpkgs.legacyPackages.${system});
    in
    {
      devShells = forAllSystems (
        pkgs: {
          default = pkgs.mkShell {
            packages = with pkgs; [
              nodejs_24
              pnpm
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
