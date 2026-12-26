import { loadEnv } from "./env.js";

describe("loadEnv", () => {
  it("applies defaults for an empty environment", () => {
    expect(loadEnv({})).toEqual({ NODE_ENV: "development", PORT: 3000 });
  });

  it("coerces PORT to a number", () => {
    expect(loadEnv({ PORT: "8080" }).PORT).toBe(8080);
  });

  it("rejects an unknown NODE_ENV", () => {
    expect(() => loadEnv({ NODE_ENV: "staging" })).toThrow(/NODE_ENV/);
  });

  it("rejects a non-numeric PORT", () => {
    expect(() => loadEnv({ PORT: "nope" })).toThrow(/PORT/);
  });
});
