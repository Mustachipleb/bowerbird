// The committed browser E2E + accessibility suite (audit P0-8 / F9).
//
// One journey through the real product in a real browser (Firefox over
// geckodriver — see src/gecko.mjs for why): landing → invite redemption →
// magic-link sign-in → account → the bower's six sections (save + reload +
// API verification), photo upload with the resize/EXIF-strip proof, the
// six-photo cap, the conditional smoking follow-up, the questionnaire cap,
// and the fr/en surfaces. Then axe over the key pages: zero serious/critical
// violations (WCAG 2.2 AA is an acceptance criterion, architecture §7).
//
// Run via `pnpm test:e2e` (repo root) or `pnpm --filter @bowerbird/e2e
// test:e2e` — src/run.mjs brings up the stack (API + SPA + SMTP sink +
// seeded invite) and geckodriver, then this file.
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { copyFileSync, existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { Browser, WebDriverSession } from "../src/driver.mjs";
import { inspectJpeg } from "../src/jpeg.mjs";

const require = createRequire(import.meta.url);
const AXE_SOURCE = readFileSync(require.resolve("axe-core/axe.min.js"), "utf8");

const BASE_URL = requiredEnv("E2E_BASE_URL");
const GECKO_URL = requiredEnv("E2E_GECKO_URL");
const INVITE_CODE = requiredEnv("E2E_INVITE_CODE");
const INBOX_FILE = requiredEnv("E2E_MAIL_INBOX");
const FIXTURE = fileURLToPath(new URL("../fixtures/gps-exif.jpg", import.meta.url));
const TEST_OUTPUT = fileURLToPath(new URL("../test-output/", import.meta.url));
// A fresh member per run: the suite never truncates the database (the
// integration suite's truncate cleans up after runs like these).
const MEMBER_EMAIL = `e2e-${Date.now()}@example.org`;

const PHOTO_CAP_MESSAGE = "Dat is het maximum (6 foto's)";
const SIX_HEADINGS_NL = [
  "Identiteit",
  "Waar je naar zoekt",
  "Jouw verhaal",
  "Foto's",
  "Dealbreakers",
  "Waarden & tempo",
];

/** @type {WebDriverSession} */
let session;
/** @type {Browser} */
let browser;

function requiredEnv(name) {
  const value = process.env[name];
  if (value === undefined || value.length === 0) {
    throw new Error(
      `${name} is not set — run this suite via \`pnpm --filter @bowerbird/e2e test:e2e\` (src/run.mjs sets it up).`,
    );
  }
  return value;
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Decode quoted-printable (nodemailer's default text encoding): drop the
 * `=` soft line breaks and expand `=XX` hex escapes. URLs in the email are
 * soft-wrapped, so the link regex would otherwise capture a truncated token.
 */
function decodeQuotedPrintable(input) {
  return input
    .replace(/=\r?\n/g, "")
    .replace(/=([0-9A-Fa-f]{2})/g, (_, hex) => String.fromCharCode(Number.parseInt(hex, 16)));
}

/** Poll the JSONL inbox for a magic-link email to `email`; return its URL. */
async function magicLinkFor(email, timeoutMs = 30_000) {
  const deadline = Date.now() + timeoutMs;
  const linkRe = /https?:\/\/[^\s<>"']+\/api\/auth\/magic-link\/[A-Za-z0-9_-]+/;
  while (Date.now() < deadline) {
    if (existsSync(INBOX_FILE)) {
      const lines = readFileSync(INBOX_FILE, "utf8")
        .split("\n")
        .filter((l) => l.length > 0);
      for (const line of lines) {
        const message = JSON.parse(line);
        const to = Array.isArray(message.to) ? message.to : [message.to];
        if (to.some((address) => String(address).toLowerCase() === email.toLowerCase())) {
          const match = linkRe.exec(decodeQuotedPrintable(message.raw ?? ""));
          if (match !== null) return match[0];
        }
      }
    }
    await sleep(300);
  }
  throw new Error(`no magic-link email for ${email} within ${timeoutMs}ms (inbox: ${INBOX_FILE})`);
}

/**
 * Follow the magic link: the emailed GET URL now serves a confirmation page
 * and consumes nothing (scanner-safe, audit P0-9) — click its button, and
 * the POST is what signs the member in. Both steps re-issue while geckodriver
 * drops navigations: a dropped navigate never reached the server, so the
 * token is still unconsumed.
 */
async function followMagicLink(link) {
  // 1. Load the emailed URL — the landing page keeps the URL on the API path.
  const loadDeadline = Date.now() + 20_000;
  let lastNav = 0;
  let landed = false;
  while (Date.now() < loadDeadline && !landed) {
    if (Date.now() - lastNav > 2000) {
      await session.navigate(link);
      lastNav = Date.now();
    }
    if ((await session.currentUrl()).includes("/api/auth/magic-link/")) landed = true;
    await sleep(300);
  }
  if (!landed) {
    throw new Error(`magic-link landing did not load (stuck at ${await session.currentUrl()})`);
  }

  // 2. Confirm: click the form's button (the POST consumes the token).
  await browser.waitFor("confirm button", async () => {
    try {
      await session.findElement("form button[type=submit]");
      return true;
    } catch {
      return null;
    }
  });
  const button = await session.findElement("form button[type=submit]");
  await session.clickElement(button);

  // 3. The POST redirects into the app.
  const appDeadline = Date.now() + 20_000;
  while (Date.now() < appDeadline) {
    const url = await session.currentUrl();
    if (!url.includes("/api/auth/magic-link/") && url.startsWith(BASE_URL)) return url;
    await sleep(300);
  }
  throw new Error(`confirm did not land on the app (stuck at ${await session.currentUrl()})`);
}

/** Headings currently rendered on the bower page. */
async function sectionHeadings() {
  return session.exec(
    "const cb = arguments[arguments.length - 1];" +
      "cb([...document.querySelectorAll('h2')].map((h) => h.textContent.trim()));",
  );
}

before(async () => {
  session = await WebDriverSession.create({
    driverUrl: GECKO_URL,
    browser: process.env.E2E_BROWSER === "chromium" ? "chromium" : "firefox",
    firefoxBin: process.env.E2E_FIREFOX_BIN ?? "",
    chromiumBin: process.env.E2E_CHROMIUM_BIN ?? "",
  });
  browser = new Browser(session, BASE_URL);
});

after(async () => {
  await session.delete().catch(() => undefined);
});

describe("landing", () => {
  it("shows the pitch and both doors (nl)", async () => {
    await browser.navAndWait("/nl");
    await browser.waitForHydration();
    // The SPA renders after hydration — wait for the content, don't read once.
    await browser.waitFor("landing h1", async () => {
      const h1 = await session.exec(
        "const cb = arguments[arguments.length - 1]; cb(document.querySelector('h1')?.textContent ?? '');",
      );
      return h1 === "Een dating community zonder spelletjes" ? true : null;
    });
    // The doors render once the session query settles (signed-out state).
    await browser.waitFor("the two doors", async () => {
      const text = await browser.bodyText();
      return text.includes("Ik heb een uitnodiging") && text.includes("Ik ben al lid")
        ? true
        : null;
    });
  });
});

describe("invite → magic link → account", () => {
  it("redeems the genesis invite and reaches the check-email page", async () => {
    await browser.navAndWait("/nl/invite");
    await browser.waitForHydration();
    await browser.typeVerified("#invite-code", INVITE_CODE);
    await browser.typeVerified("#invite-email", MEMBER_EMAIL);
    await browser.checkVerified("#invite-age");

    // The submit button enables only after the 18+ attestation.
    await browser.waitFor("submit enabled", async () => {
      const disabled = await session.exec(
        "const cb = arguments[arguments.length - 1];" +
          "cb(document.querySelector('form button[type=submit]')?.disabled ?? true);",
      );
      return disabled === false ? true : null;
    });
    const submit = await session.findElement("form button[type=submit]");
    await session.clickElement(submit);

    await browser.waitFor("check-email page", async () =>
      (await session.currentUrl()).endsWith("/nl/check-email") ? true : null,
    );
    await browser.waitForHydration();
    const text = await browser.bodyText();
    assert.ok(text.includes("Check je mailbox"), "check-email heading missing");
  });

  it("the magic link signs the member in", async () => {
    const link = await magicLinkFor(MEMBER_EMAIL);
    const landed = await followMagicLink(link);
    assert.ok(landed.endsWith("/nl"), `expected to land on /nl, got ${landed}`);
    await browser.waitForHydration();
    const me = await browser.apiGet("/api/auth/session");
    assert.equal(me.email, MEMBER_EMAIL);
  });

  it("the account page offers the bower and navigates to it", async () => {
    await browser.navAndWait("/nl/account");
    await browser.waitFor("bower CTA", async () =>
      (await browser.bodyText()).includes("Open je bower") ? true : null,
    );
    await browser.clickLink("Open je bower");
    await browser.waitFor("bower page", async () =>
      (await session.currentUrl()).endsWith("/nl/bower") ? true : null,
    );
    await browser.waitForHydration();
  });
});

describe("bower: six sections", () => {
  it("renders all six headings and no completeness metric", async () => {
    await browser.waitFor("section headings", async () =>
      (await sectionHeadings()).length > 0 ? true : null,
    );
    const headings = await sectionHeadings();
    for (const heading of SIX_HEADINGS_NL) {
      assert.ok(
        headings.includes(heading),
        `missing section heading "${heading}" (got: ${headings.join(" | ")})`,
      );
    }
    const text = await browser.bodyText();
    assert.doesNotMatch(
      text,
      /compleet|volledigheid|%\s*klaar/i,
      "a completeness metric leaked in",
    );
  });

  it("identity: saves, and persists across reload", async () => {
    await browser.selectVerified("#bower-gender", "woman");
    await browser.typeVerified("#bower-pronouns", "they/them");
    await browser.clickChip("Vrouwen");
    await browser.clickChip("Non-binaire mensen");
    await browser.clickSectionSave("Identiteit");
    await browser.waitForSectionSaved("Identiteit");

    await browser.navAndWait("/nl/bower");
    await browser.waitForHydration();
    await browser.waitFor("identity restored", async () => {
      const value = await session.exec(
        "const cb = arguments[arguments.length - 1]; cb(document.querySelector('#bower-gender')?.value ?? '');",
      );
      return value === "woman" ? true : null;
    });
    const pronouns = await session.exec(
      "const cb = arguments[arguments.length - 1]; cb(document.querySelector('#bower-pronouns')?.value ?? '');",
    );
    const pressed = await session.exec(
      "const cb = arguments[arguments.length - 1];" +
        "cb([...document.querySelectorAll('button[aria-pressed]')].filter((b) => b.getAttribute('aria-pressed') === 'true' && ['Vrouwen','Non-binaire mensen'].includes(b.textContent.trim())).length);",
    );
    assert.equal(pronouns, "they/them");
    assert.equal(pressed, 2, "attraction chips did not persist");
  });

  it("looking-for: saves and persists via the API", async () => {
    await browser.selectVerified("#bower-intent", "relationship");
    await browser.typeVerified("#bower-birth-year", "1990");
    await browser.typeVerified("#bower-city", "Gent");
    await browser.typeVerified("#bower-age-min", "25");
    await browser.typeVerified("#bower-age-max", "45");
    await browser.clickSectionSave("Waar je naar zoekt");
    await browser.waitForSectionSaved("Waar je naar zoekt");

    const profile = await browser.apiGet("/api/me/profile");
    assert.equal(profile.intent, "relationship");
    assert.equal(profile.birthYear, 1990);
    assert.equal(profile.city, "Gent");
    assert.equal(profile.ageRangeMin, 25);
    assert.equal(profile.ageRangeMax, 45);
  });

  it("story: the bio persists", async () => {
    const bio = "Ik verzamel fijne momenten, niet likes.";
    await browser.typeVerified("#bower-bio", bio);
    await browser.clickSectionSave("Jouw verhaal");
    await browser.waitForSectionSaved("Jouw verhaal");
    const profile = await browser.apiGet("/api/me/profile");
    assert.equal(profile.bio, bio);
  });

  it(
    "photos: an upload is re-encoded — resized, EXIF stripped",
    async () => {
      // The fixture itself: 2500x1400 with an EXIF (APP1) segment.
      const fixture = inspectJpeg(readFileSync(FIXTURE));
      assert.equal(fixture.magic, true, "fixture is not a JPEG");
      assert.equal(
        fixture.exif,
        true,
        "fixture carries no EXIF — the strip proof would be vacuous",
      );
      assert.equal(fixture.width, 2500);
      assert.equal(fixture.height, 1400);

      await browser.waitFor("empty photos state", async () =>
        (await browser.bodyText()).includes("Nog geen foto's.") ? true : null,
      );
      await browser.uploadFile("#bower-photo-upload", FIXTURE);
      await browser.waitFor("photo rendered", async () => {
        try {
          await session.findElement('img[alt="Foto 1"]');
          return true;
        } catch {
          return null;
        }
      });

      const photos = await browser.apiGet("/api/me/photos");
      assert.equal(photos.length, 1);
      assert.equal(photos[0].width, 1600, "not resized to the 1600px cap");
      assert.equal(photos[0].height, 896);

      // The bytes served back: JPEG magic, no EXIF APP1, decoded at 1600px.
      const bytes = await session.exec(
        "const cb = arguments[arguments.length - 1];" +
          "fetch(arguments[0], { credentials: 'include' }).then(async (r) => {" +
          "  const buf = new Uint8Array(await r.arrayBuffer());" +
          "  const magic = buf[0] === 0xFF && buf[1] === 0xD8 && buf[2] === 0xFF;" +
          "  let exif = false;" +
          "  for (let i = 2; i < buf.length - 1; i++) {" +
          "    if (buf[i] === 0xFF && buf[i + 1] === 0xE1) { exif = true; break; }" +
          "  }" +
          "  const bmp = await createImageBitmap(new Blob([buf], { type: 'image/jpeg' }));" +
          "  cb(JSON.stringify({ magic, exif, w: bmp.width, h: bmp.height }));" +
          "}).catch((e) => cb('ERR:' + e.message));",
        [`/api/me/photos/${photos[0].id}`],
      );
      const parsed = typeof bytes === "string" ? JSON.parse(bytes) : bytes;
      assert.equal(parsed.magic, true, "served bytes are not a JPEG");
      assert.equal(parsed.exif, false, "EXIF survived the pipeline");
      assert.equal(parsed.w, 1600);
      assert.equal(parsed.h, 896);
    },
    { timeout: 120_000 },
  );

  it(
    "photos: the cap disables upload at six; delete re-enables it",
    async () => {
      // Each upload gets a distinct temp copy: setting the *identical* file
      // path on a Firefox file input twice can be a no-op (no change event).
      const uploadOne = async (target) => {
        for (let attempt = 0; attempt < 3; attempt += 1) {
          const tmp = join(TEST_OUTPUT, `photo-${Date.now()}-${attempt}.jpg`);
          copyFileSync(FIXTURE, tmp);
          await browser.uploadFile("#bower-photo-upload", tmp);
          const deadline = Date.now() + 8000;
          while (Date.now() < deadline) {
            try {
              await session.findElement(`img[alt="${target}"]`);
              return true;
            } catch {
              // not yet
            }
            await sleep(300);
          }
        }
        return false;
      };

      // Photo 1 exists; add five more to reach the cap.
      for (let i = 1; i < 6; i += 1) {
        const landed = await uploadOne(`Foto ${i + 1}`);
        if (!landed) {
          const count = await browser
            .apiGet("/api/me/photos")
            .then((p) => p.length)
            .catch(() => "?");
          throw new Error(
            `upload "Foto ${i + 1}" did not land (apiCount=${count}, alerts="${await browser.alerts()}")`,
          );
        }
      }

      const photos = await browser.apiGet("/api/me/photos");
      const inputDisabled = await session.exec(
        "const cb = arguments[arguments.length - 1]; cb(document.querySelector('#bower-photo-upload')?.disabled ?? false);",
      );
      const text = await browser.bodyText();
      assert.equal(photos.length, 6);
      assert.equal(inputDisabled, true, "upload input not disabled at the cap");
      assert.ok(
        text.includes(PHOTO_CAP_MESSAGE),
        `cap message missing (alerts: ${await browser.alerts()})`,
      );

      await browser.clickChip("Verwijderen");
      await browser.waitFor("upload re-enabled after delete", async () => {
        const enabled = await session.exec(
          "const cb = arguments[arguments.length - 1]; cb(!document.querySelector('#bower-photo-upload')?.disabled ?? true);",
        );
        return enabled === true ? true : null;
      });
      const afterDelete = await browser.apiGet("/api/me/photos");
      assert.equal(afterDelete.length, 5);
    },
    { timeout: 240_000 },
  );

  it("dealbreakers: the quit question follows the smoking habit", async () => {
    const question = "Zou je volledig stoppen voor een potentiële partner?";

    await browser.selectVerified("#bower-smoking-habit", "occasional");
    await browser.waitFor("quit question appears", async () =>
      (await browser.bodyText()).includes(question) ? true : null,
    );
    await browser.checkVerified("#bower-smoking-quit");
    await browser.clickSectionSave("Dealbreakers");
    await browser.waitForSectionSaved("Dealbreakers");
    let profile = await browser.apiGet("/api/me/profile");
    assert.equal(profile.dealbreakers.smoking?.habit, "occasional");
    assert.equal(profile.dealbreakers.smoking?.willingToQuit, true);

    await browser.selectVerified("#bower-smoking-habit", "regular");
    await browser.waitFor("quit question hidden", async () =>
      !(await browser.bodyText()).includes(question) ? true : null,
    );
    await browser.clickSectionSave("Dealbreakers");
    await browser.waitForSectionSaved("Dealbreakers");
    profile = await browser.apiGet("/api/me/profile");
    assert.equal(profile.dealbreakers.smoking?.habit, "regular");
    assert.equal(
      profile.dealbreakers.smoking?.willingToQuit,
      undefined,
      "willingToQuit should be dropped",
    );
  });

  it("questionnaire: five picks cap the sixth; the pace card persists", async () => {
    for (const label of ["Eerlijkheid", "Loyaliteit", "Mildheid", "Humor", "Nieuwsgierigheid"]) {
      await browser.clickChip(label);
    }
    const sixthDisabled = await session.exec(
      "const cb = arguments[arguments.length - 1];" +
        "const btn = [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Creativiteit');" +
        "cb(btn?.disabled ?? false);",
    );
    const text = await browser.bodyText();
    assert.equal(sixthDisabled, true, "the sixth value was not disabled");
    assert.ok(text.includes("5 van 5 gekozen"), "counter missing");

    await browser.selectVerified("#bower-meeting-pace", "meet_soon");
    await browser.clickSectionSave("Waarden & tempo");
    await browser.waitForSectionSaved("Waarden & tempo");
    const profile = await browser.apiGet("/api/me/profile");
    const q = profile.questionnaire;
    assert.deepEqual(q.values, ["honesty", "loyalty", "kindness", "humor", "curiosity"]);
    assert.equal(q.paceCard?.meetingPace, "meet_soon");
  });
});

describe("locales", () => {
  it("fr: the bower headings are translated", async () => {
    await browser.navAndWait("/fr/bower");
    await browser.waitFor("fr headings", async () => {
      const headings = await sectionHeadings();
      return headings.includes("Identité") &&
        headings.includes("Vos non-négociables") &&
        headings.includes("Valeurs & rythme")
        ? true
        : null;
    });
  });

  it("en: the bower headings are translated", async () => {
    await browser.navAndWait("/en/bower");
    await browser.waitFor("en headings", async () => {
      const headings = await sectionHeadings();
      return headings.includes("Identity") && headings.includes("Values & pace") ? true : null;
    });
  });
});

describe("introductions (M3)", () => {
  it("the account page offers the introductions CTA and the daily set settles", async () => {
    await browser.navAndWait("/nl/account");
    await browser.waitFor("introductions CTA", async () =>
      (await browser.bodyText()).includes("Bekijk de voorstellingen van vandaag") ? true : null,
    );
    await browser.clickLink("Bekijk de voorstellingen van vandaag");
    await browser.waitFor("introductions page", async () =>
      (await session.currentUrl()).endsWith("/nl/introductions") ? true : null,
    );
    await browser.waitForHydration();
    // The daily-set query resolves — the member sees either today's cards or
    // the kind empty-pool message, never a spinner forever.
    await browser.waitFor("daily set settled", async () => {
      const text = await browser.bodyText();
      return text.includes("Voorstellingen van vandaag") && !text.includes("Laden…") ? true : null;
    });
    const text = await browser.bodyText();
    // Anti-gamification posture + no leaked i18n keys (spec §2.2/§4.3).
    assert.ok(!text.includes("introductions."), "no raw i18n keys on the page");
    assert.ok(!text.includes("%"), "no percentage anywhere on the page");
  });
});

describe("PWA (M6 — installable, privacy-safe app shell)", () => {
  const CLIENT_DIR = fileURLToPath(new URL("../../web/build/client/", import.meta.url));

  it("the build emits a localised-free manifest with brand + icons only", () => {
    const manifestPath = join(CLIENT_DIR, "manifest.webmanifest");
    assert.ok(existsSync(manifestPath), "manifest.webmanifest is built");
    const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
    assert.equal(manifest.name, "Bowerbird");
    assert.equal(manifest.short_name, "Bowerbird");
    assert.equal(manifest.start_url, "/", "start_url is the locale-redirect route");
    assert.equal(manifest.display, "standalone");
    // Brand colours updated with the design-system pass (design.md §3.1,
    // 2026-12): terracotta primary on warm paper — deliberately updated
    // with the redesign, not a regression (the old emerald/stone values
    // predate the token palette).
    assert.equal(manifest.theme_color, "#9c4221");
    assert.equal(manifest.background_color, "#fbf8f2");
    assert.equal(manifest.icons.length, 3);
    assert.ok(
      manifest.icons.some((icon) => icon.purpose === "maskable"),
      "a maskable icon exists for Android masks",
    );
    // No `description`/`lang`: a static manifest cannot be localised and
    // every user-facing string must exist in nl/fr/en (TODO P4-1 decision).
    assert.equal(manifest.description, undefined);
    assert.equal(manifest.lang, undefined);
  });

  it("the service worker precaches build artefacts only — never /api", () => {
    const swPath = join(CLIENT_DIR, "sw.js");
    assert.ok(existsSync(swPath), "sw.js is built");
    const sw = readFileSync(swPath, "utf8");
    // The injected precache manifest (injectManifest mode): entries have
    // the shape {"revision":…,"url":"…"}. Match that exact shape so the
    // Workbox internals (which use `url:` identifiers, never this literal)
    // cannot false-positive. NB: match real API *paths* (pathname), not
    // substrings — the web client's own bundle is literally named
    // `assets/api-*.js`.
    const urls = [...sw.matchAll(/\{"revision":(?:null|"[^"]*"),"url":"([^"]+)"\}/g)].map(
      (m) => m[1],
    );
    assert.ok(urls.length > 10, `precache manifest has entries (got ${urls.length})`);
    const apiLike = urls.filter((url) => {
      const path = url.startsWith("http") ? new URL(url).pathname : url;
      return path === "/api" || path.startsWith("/api/");
    });
    assert.deepEqual(apiLike, [], "no /api URL is ever precached");
    // The SPA shell is precached with a per-build revision: the navigation
    // fallback binds to it (createHandlerBoundToURL throws for URLs outside
    // the manifest — a build without this entry silently loses the
    // fallback route).
    assert.ok(urls.includes("/index.html"), "the SPA shell is precached");
    // Navigations to /api must never fall back to the SPA shell…
    assert.match(sw, /denylist:\[[^\]]*api/, "navigate fallback denylists /api");
    // …and there is no runtime caching of anything (privacy: API/photo
    // responses are never stored by the app shell).
    assert.ok(!/runtimeCaching/.test(sw), "no runtimeCaching configuration");
    // Respectful updates: the worker accepts SKIP_WAITING from the UI only.
    assert.match(sw, /SKIP_WAITING/);
    // Web push (M6, TODO P4-2): the worker shows the neutral payload
    // verbatim and handles the click — no content derivation, no silent
    // pushes (userVisibleOnly is enforced client-side at subscribe).
    assert.match(sw, /showNotification/);
    assert.match(sw, /notificationclick/);
  });

  it("serves the push public-key endpoint (null = VAPID unconfigured, dev default)", async () => {
    // Fail-safe posture: without VAPID keys the API answers publicKey null
    // and the client offers no push toggle at all. The dev stack ships no
    // keys on purpose — production keys are operator-generated (README).
    const response = await fetch(`${BASE_URL}/api/push/public-key`);
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.ok(
      body.publicKey === null || typeof body.publicKey === "string",
      "publicKey is null or a string",
    );
  });

  it(
    "the browser registers the SW and links the manifest",
    async () => {
      await browser.navAndWait("/nl");
      await browser.waitForHydration();
      // The manifest link is in the served HTML.
      const manifestHref = await session.exec(
        "const cb = arguments[arguments.length - 1]; cb(document.querySelector('link[rel=\"manifest\"]')?.href ?? null);",
      );
      assert.ok(manifestHref !== null, "index.html links the web manifest");
      // The manifest itself is served with the right type.
      const manifestResponse = await fetch(`${BASE_URL}/manifest.webmanifest`);
      assert.equal(manifestResponse.status, 200);
      assert.match(
        manifestResponse.headers.get("content-type") ?? "",
        /application\/manifest\+json/,
      );
      // Firefox registers /sw.js (127.0.0.1 is a trustworthy origin).
      await browser.waitFor("service worker registration", async () => {
        const registration = await session.exec(
          "const cb = arguments[arguments.length - 1]; navigator.serviceWorker.getRegistration().then((r) => cb(r ? { scope: r.scope, active: !!r.active } : null));",
        );
        return registration !== null && registration.active === true ? registration : null;
      });
    },
    { timeout: 60_000 },
  );

  it(
    "no /api response is ever stored in a cache (the privacy guarantee)",
    async () => {
      await browser.navAndWait("/nl/account");
      await browser.waitForHydration();
      // The app has now made several /api calls (session, account data) with
      // the SW active — none of them may live in any Cache.
      const cacheReport = await session.exec(`
      const cb = arguments[arguments.length - 1];
      (async () => {
        const names = await caches.keys();
        const apiEntries = [];
        let total = 0;
        for (const name of names) {
          const cache = await caches.open(name);
          const keys = await cache.keys();
          total += keys.length;
          for (const key of keys) {
            // Real API paths only — the web client's own bundle is named
            // assets/api-*.js and must not false-positive.
            const path = new URL(key.url).pathname;
            if (path === "/api" || path.startsWith("/api/")) apiEntries.push(key.url);
          }
        }
        cb({ names, total, apiEntries });
      })();
    `);
      assert.ok(cacheReport.total > 0, "the precache actually holds the app shell");
      assert.deepEqual(cacheReport.apiEntries, [], "no /api URL in any cache");
    },
    { timeout: 60_000 },
  );
});

describe("accessibility (axe — zero serious/critical violations)", () => {
  /** Per-page readiness so axe runs on the settled UI, not a spinner. */
  const readyChecks = {
    "/nl": async () => await sectionHasText("h1", "Een dating community"),
    "/fr": async () => sectionHasText("h1", null),
    "/en": async () => sectionHasText("h1", null),
    "/nl/join": async () => !!(await findOptional("#join-email")),
    "/nl/invite": async () => !!(await findOptional("#invite-code")),
    "/nl/check-email": async () => (await browser.bodyText()).includes("Check je mailbox"),
    "/nl/magic-link-error": async () => (await browser.bodyText()).length > 0,
    "/nl/account": async () => (await browser.bodyText()).includes("Open je bower"),
    "/nl/bower": async () => (await sectionHeadings()).includes("Identiteit"),
    "/fr/bower": async () => (await sectionHeadings()).includes("Identité"),
    "/nl/introductions": async () => {
      const text = await browser.bodyText();
      return text.includes("Voorstellingen van vandaag") && !text.includes("Laden…");
    },
    "/nl/conversations": async () => {
      const text = await browser.bodyText();
      return text.includes("Gesprekken") && !text.includes("Laden…");
    },
    // Public M6 pages (TODO P4-3) — no session needed; axe on the settled
    // heading (P4-6 accessibility pass).
    "/nl/funding": async () => (await sectionHasText("h1", "Financiering & beloften")),
    "/nl/safety": async () => (await sectionHasText("h1", "Safety & support")),
    "/nl/guidelines": async () => (await sectionHasText("h1", "Gedragsregels")),
  };

  async function findOptional(css) {
    try {
      return await session.findElement(css);
    } catch {
      return null;
    }
  }

  async function sectionHasText(selector, needle) {
    const text = await session.exec(
      "const cb = arguments[arguments.length - 1]; cb(document.querySelector(arguments[0])?.textContent ?? '');",
      [selector],
    );
    return needle === null ? text.length > 0 : text.includes(needle);
  }

  for (const path of Object.keys(readyChecks)) {
    it(
      `no serious/critical violations on ${path}`,
      async () => {
        await browser.navAndWait(path);
        await browser.waitForHydration();
        await browser.waitFor(`page ready: ${path}`, readyChecks[path], 15_000);
        await sleep(300); // late-rendered content settles

        const result = await browser.runAxe(AXE_SOURCE);
        const blocking = result.violations.filter(
          (v) => v.impact === "serious" || v.impact === "critical",
        );
        if (result.violations.length > 0) {
          // Non-blocking violations stay visible in the run log.
          console.warn(
            `[axe] ${path}: ${result.violations.length} violation(s): ` +
              result.violations.map((v) => `${v.id}(${v.impact})`).join(", "),
          );
        }
        assert.equal(
          blocking.length,
          0,
          `serious/critical violations on ${path}: ${JSON.stringify(
            blocking.map((v) => ({
              id: v.id,
              impact: v.impact,
              help: v.help,
              targets: v.nodes.map((n) => n.target.join(" ")),
            })),
            null,
            1,
          )}`,
        );
      },
      { timeout: 90_000 },
    );
  }
});
