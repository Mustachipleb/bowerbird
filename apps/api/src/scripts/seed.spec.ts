import { describe, expect, it } from "@jest/globals";

import { parseArgs } from "./seed.js";

/**
 * The seed's argument contract (audit P0-9): a user account may only be
 * created/promoted with an explicit 18+ attestation. Genesis codes (no user)
 * need nothing — the e2e stack seeds with `--genesis 1` only.
 */
describe("seed parseArgs", () => {
  it("parses a full admin invocation", () => {
    expect(
      parseArgs([
        "--email",
        "Ops@Example.org",
        "--age-confirmed",
        "--locale",
        "fr",
        "--genesis",
        "3",
      ]),
    ).toEqual({ email: "ops@example.org", locale: "fr", genesis: 3, ageConfirmed: true });
  });

  it("refuses --email without the attestation flag", () => {
    expect(() => parseArgs(["--email", "ops@example.org"])).toThrow(/18\+ attestation/);
  });

  it("allows genesis-only runs (no user is created)", () => {
    expect(parseArgs(["--genesis", "1"])).toEqual({
      email: null,
      locale: "nl",
      genesis: 1,
      ageConfirmed: false,
    });
  });

  it("keeps the other refusals intact", () => {
    expect(() => parseArgs(["--email"])).toThrow(/requires a value/);
    expect(() => parseArgs(["--locale", "de", "--age-confirmed"])).toThrow(/nl, fr or en/);
    expect(() => parseArgs(["--genesis", "-1"])).toThrow(/between 0 and 10000/);
    expect(() => parseArgs(["--nope"])).toThrow(/Unknown argument/);
  });
});
