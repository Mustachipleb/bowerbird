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
            ];

            shellHook = # sh
              ''
                echo "bowerbird dev shell — node $(node --version), pnpm $(pnpm --version)"
                echo "next: pnpm install && pnpm dev:api / pnpm dev:web"
              '';
          };
        }
      );
    };
}
