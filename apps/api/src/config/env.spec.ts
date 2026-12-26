import { DEV_DATABASE_URL_DEFAULT, loadEnv } from "./env.js";

/** Minimal valid environment for these tests. */
function baseEnv(overrides: Record<string, string> = {}): NodeJS.ProcessEnv {
  return { NODE_ENV: "development", ...overrides };
}

describe("loadEnv (M1 additions)", () => {
  it("applies dev defaults (database → dev compose, mail → Mailpit)", () => {
    const env = loadEnv(baseEnv());
    expect(env.DATABASE_URL).toBe(DEV_DATABASE_URL_DEFAULT);
    expect(env.MAIL_MODE).toBe("smtp");
    expect(env.SMTP_HOST).toBe("localhost");
    expect(env.SMTP_PORT).toBe(1025);
    expect(env.SESSION_TTL_DAYS).toBe(30);
    expect(env.MAGIC_LINK_TTL_MINUTES).toBe(15);
    expect(env.INVITE_TTL_DAYS).toBe(30);
    expect(env.INVITES_PER_MONTH).toBe(2);
    expect(env.INVITE_CAP).toBe(5);
  });

  it("requires DATABASE_URL in production (fail fast, no default)", () => {
    expect(() => loadEnv(baseEnv({ NODE_ENV: "production" }))).toThrow(/DATABASE_URL/);
    expect(() =>
      loadEnv(baseEnv({ NODE_ENV: "production", DATABASE_URL: "postgresql://x/y" })),
    ).not.toThrow();
  });

  it("refuses the memory mail transport in production", () => {
    expect(() =>
      loadEnv(
        baseEnv({
          NODE_ENV: "production",
          DATABASE_URL: "postgresql://x/y",
          MAIL_MODE: "memory",
        }),
      ),
    ).toThrow(/MAIL_MODE/);
  });

  it("normalizes the web app origin (no trailing slash)", () => {
    const env = loadEnv(baseEnv({ WEB_APP_URL: "https://bowerbird.example.org///" }));
    expect(env.WEB_APP_URL).toBe("https://bowerbird.example.org");
  });

  it("treats empty optional strings as unset (compose passes empties through)", () => {
    const env = loadEnv(baseEnv({ SMTP_USER: "", SMTP_PASSWORD: "", WEBAUTHN_RP_ID: "" }));
    expect(env.SMTP_USER).toBeUndefined();
    expect(env.SMTP_PASSWORD).toBeUndefined();
    expect(env.WEBAUTHN_RP_ID).toBeUndefined();
  });

  it("rejects malformed numbers and emails early", () => {
    expect(() => loadEnv(baseEnv({ PORT: "not-a-port" }))).toThrow(/PORT/);
    expect(() => loadEnv(baseEnv({ SESSION_TTL_DAYS: "-3" }))).toThrow(/SESSION_TTL_DAYS/);
  });

  it("keeps the readable multi-field report for bad configs", () => {
    try {
      loadEnv(baseEnv({ NODE_ENV: "production", MAIL_MODE: "memory" }));
      throw new Error("should have thrown");
    } catch (err) {
      const message = (err as Error).message;
      expect(message).toContain("Invalid environment configuration");
      expect(message).toContain("DATABASE_URL");
      expect(message).toContain("MAIL_MODE");
    }
  });
});

describe("loadEnv (M2 photo storage)", () => {
  it("defaults to the local driver on a mounted-volume path", () => {
    const env = loadEnv(baseEnv());
    expect(env.STORAGE_DRIVER).toBe("local");
    expect(env.STORAGE_LOCAL_DIR).toBe("/data/photos");
  });

  it("requires the S3 settings when STORAGE_DRIVER=s3", () => {
    expect(() => loadEnv(baseEnv({ STORAGE_DRIVER: "s3" }))).toThrow(/S3_BUCKET/);
    expect(() => loadEnv(baseEnv({ STORAGE_DRIVER: "s3", S3_BUCKET: "bowerbird-photos" }))).toThrow(
      /S3_ACCESS_KEY_ID/,
    );
    const env = loadEnv(
      baseEnv({
        STORAGE_DRIVER: "s3",
        S3_BUCKET: "bowerbird-photos",
        S3_ACCESS_KEY_ID: "key",
        S3_SECRET_ACCESS_KEY: "secret",
        S3_ENDPOINT: "https://fsn1.your-objectstorage.com",
      }),
    );
    expect(env.STORAGE_DRIVER).toBe("s3");
    expect(env.S3_BUCKET).toBe("bowerbird-photos");
  });

  it("treats empty S3 strings as unset (compose passes empties through)", () => {
    expect(() =>
      loadEnv(
        baseEnv({
          STORAGE_DRIVER: "s3",
          S3_BUCKET: "",
          S3_ACCESS_KEY_ID: "k",
          S3_SECRET_ACCESS_KEY: "s",
        }),
      ),
    ).toThrow(/S3_BUCKET/);
  });
});
