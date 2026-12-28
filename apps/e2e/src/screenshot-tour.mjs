// The screenshot tour: a scripted, two-person "finding each other" scenario
// that captures verified screenshots of every happy-flow beat into
// docs/screenshots/ (PNGs + manifest.json). This is the research payoff of
// "can the agent see the website itself": headless Firefox over geckodriver
// answers the W3C screenshot endpoint (driver.mjs → WebDriverSession.
// screenshot), so the tour can look at every page — programmatically.
//
// The model never receives images: every shot is guarded by a state
// assertion (DOM text or API state) and every PNG is validated by parsing
// its IHDR (dimensions) + a size floor (a rendered page is never tiny).
//
// The scenario runs on a FRESH database (bowerbird_tour, dropped + recreated
// per run) so the world contains exactly two members — Anouk and Bram — and
// each one's daily introduction set is exactly the other. That makes the
// bilateral-opt-in match deterministic instead of scheduler-dependent.
//
// Run:  node src/screenshot-tour.mjs          (from apps/e2e; needs a built
//       contracts/API/web + a dev Postgres — same prerequisites as the
//       browser suite; `pnpm --filter @bowerbird/e2e screenshots`)
//
// Deliberately dependency-free (node: built-ins only), like the rest of the
// e2e tooling.
import { createRequire } from "node:module";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { Browser, WebDriverSession } from "./driver.mjs";
import {
  resolveChromedriver,
  resolveChromiumBin,
  resolveFirefoxBin,
  resolveGeckodriver,
  startWebDriver,
} from "./gecko.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, "..", "..", "..");
const apiDir = join(repoRoot, "apps", "api");
const outDirArg = process.argv.indexOf("--out");
const OUT_DIR =
  outDirArg >= 0 && process.argv[outDirArg + 1] !== undefined
    ? resolve(process.argv[outDirArg + 1])
    : join(repoRoot, "docs", "screenshots");

// Distinct ports so a tour never collides with a concurrently running suite.
const API_PORT = Number(process.env.E2E_TOUR_API_PORT ?? "3223");
const WEB_PORT = Number(process.env.E2E_TOUR_WEB_PORT ?? "3224");
const SMTP_PORT = Number(process.env.E2E_TOUR_SMTP_PORT ?? "3225");
const GECKO_PORT = Number(process.env.E2E_TOUR_GECKO_PORT ?? "3299");

const ADMIN_DB_URL =
  process.env.E2E_TOUR_ADMIN_URL ?? "postgresql://bowerbird:bowerbird@localhost:5432/postgres";
const TOUR_DB_NAME = "bowerbird_tour";
const TOUR_DB_URL = `postgresql://bowerbird:bowerbird@localhost:5432/${TOUR_DB_NAME}`;

const FIXTURE = fileURLToPath(new URL("../fixtures/gps-exif.jpg", import.meta.url));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// --- the two members --------------------------------------------------------

const STAMP = Date.now();
const ANOUK = {
  name: "Anouk",
  email: `anouk-${STAMP}@example.org`,
  gender: "woman",
  pronouns: "she/her",
  attraction: "Mannen",
  birthYear: "1992",
  city: "Antwerpen",
  bio: "Anouk — verzamelt vinyl en lange wandelingen.",
  needle: "Anouk — verzamelt vinyl",
};
const BRAM = {
  name: "Bram",
  email: `bram-${STAMP}@example.org`,
  gender: "man",
  pronouns: "he/him",
  attraction: "Vrouwen",
  birthYear: "1990",
  city: "Antwerpen",
  bio: "Bram — bouwt meubels en fietsert naar elk gesprek.",
  needle: "Bram — bouwt meubels",
};
const MESSAGE = "Hoi! Jullie opener is goed — koffie dit weekend?";

// --- manifest + shot capture -------------------------------------------------

/** Every captured shot: file, who, page, the assertion that guarded it. */
const manifest = [];
let shotCounter = 0;
let stackStarted = false;
/** Live resources, so both the success and the failure path can tear down. */
const resources = { geckos: [], anoukSession: null, bramSession: null };

/**
 * Terminate with the right exit code. The stack's own SIGTERM handler
 * (registered on this process at startStack) kills the API child
 * synchronously, then exits 0 once web/SMTP are closed; ours is registered
 * after it, so signal handlers run in registration order and the process
 * always exits with `code` — even on failure, without orphaning children.
 */
async function shutdownAndExit(code) {
  if (!stackStarted) {
    process.exit(code);
  }
  process.once("SIGTERM", () => process.exit(code));
  process.kill(process.pid, "SIGTERM");
  setTimeout(() => process.exit(code), 15_000).unref(); // never hang
}

/**
 * Validate a PNG by parsing its structure — the model never sees the image,
 * so the evidence is bytes: signature, IHDR dimensions, a size floor (a
 * rendered page is never tiny; a blank/error page is).
 */
function validatePng(buf, file) {
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  if (buf.length < 64 || !buf.subarray(0, 8).equals(signature)) {
    throw new Error(`${file}: not a PNG (bad signature, ${buf.length} bytes)`);
  }
  if (buf.toString("ascii", 12, 16) !== "IHDR") {
    throw new Error(`${file}: PNG has no IHDR chunk at the expected offset`);
  }
  const width = buf.readUInt32BE(16);
  const height = buf.readUInt32BE(20);
  if (width < 320 || height < 240) {
    throw new Error(`${file}: implausible dimensions ${width}x${height}`);
  }
  if (buf.length < 10_000) {
    throw new Error(`${file}: only ${buf.length} bytes — likely a blank page`);
  }
  return { width, height, bytes: buf.length };
}

/** Scroll the section card with this exact heading to the top of the viewport. */
async function scrollToHeading(session, heading) {
  await session.exec(
    "const cb = arguments[arguments.length - 1];" +
      "const h = [...document.querySelectorAll('h2')].find((x) => x.textContent.trim() === arguments[0]);" +
      "if (h !== undefined) { h.scrollIntoView({ block: 'start' }); cb('ok'); } else cb('missing');",
    [heading],
  );
  await sleep(350); // let lazy images/fonts settle before the shot
}

/**
 * Capture one shot: run the state assertion first — polled until it returns
 * truthy (a string describing the verified state) or the 20s deadline hits,
 * so a shot only ever documents a settled state — then scroll target into
 * view if asked, screenshot, validate the PNG, write it, record the entry.
 * An assertion that throws is a hard error (wrong world, not a race).
 */
async function shot(session, file, opts) {
  const { title, who, url, assert, scrollHeading } = opts;
  let assertion = null;
  const deadline = Date.now() + 20_000;
  while (Date.now() < deadline) {
    assertion = await assert();
    if (assertion) break;
    await sleep(300);
  }
  if (!assertion) {
    // Self-explaining failure: what was the page when the budget ran out?
    let diag = "";
    try {
      const url = await session.currentUrl();
      const bodyLen = await session.exec(
        "const cb = arguments[arguments.length - 1]; cb(document.body?.innerText?.length ?? -1);",
      );
      const h1 = await session.exec(
        "const cb = arguments[arguments.length - 1]; cb(document.querySelector('h1')?.textContent ?? '');",
      );
      diag = ` (page: ${url}, body ${bodyLen} chars, h1 "${h1}")`;
    } catch {
      // diagnostics are best effort
    }
    throw new Error(`shot ${file}: the state assertion never passed${diag}`);
  }
  if (scrollHeading !== undefined) {
    await scrollToHeading(session, scrollHeading);
  }
  const png = await session.screenshot();
  const dims = validatePng(png, file);
  writeFileSync(join(OUT_DIR, file), png);
  manifest.push({ file, step: ++shotCounter, title, who, url, assertion, ...dims });
  console.log(
    `  [${String(shotCounter).padStart(2, "0")}] ${file} — ${dims.width}x${dims.height}, ` +
      `${Math.round(dims.bytes / 1024)} KB — ${assertion}`,
  );
}

/** The page's h1 text (the public pages are heading-verified). */
async function h1Text(session) {
  return session.exec(
    "const cb = arguments[arguments.length - 1]; cb(document.querySelector('h1')?.textContent ?? '');",
  );
}

// --- mail helpers (same proven mechanics as the browser suite) --------------

function decodeQuotedPrintable(input) {
  return input
    .replace(/=\r?\n/g, "")
    .replace(/=([0-9A-Fa-f]{2})/g, (_, hex) => String.fromCharCode(Number.parseInt(hex, 16)));
}

async function magicLinkFor(inboxFile, email, timeoutMs = 30_000) {
  const deadline = Date.now() + timeoutMs;
  const linkRe = /https?:\/\/[^\s<>"']+\/api\/auth\/magic-link\/[A-Za-z0-9_-]+/;
  while (Date.now() < deadline) {
    if (existsSync(inboxFile)) {
      const lines = readFileSync(inboxFile, "utf8")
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
  throw new Error(`no magic-link email for ${email} within ${timeoutMs}ms`);
}

/** Load the emailed magic-link URL (the scanner-safe confirmation page). */
async function openMagicLinkLanding(session, link) {
  const deadline = Date.now() + 20_000;
  let lastNav = 0;
  let landed = false;
  while (Date.now() < deadline && !landed) {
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
}

/** Click the confirmation page's button — the POST is what signs the member in. */
async function confirmMagicLink(session, browser, webUrl) {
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

  const deadline = Date.now() + 20_000;
  while (Date.now() < deadline) {
    const url = await session.currentUrl();
    if (!url.includes("/api/auth/magic-link/") && url.startsWith(webUrl)) return url;
    await sleep(300);
  }
  throw new Error(`confirm did not land on the app (stuck at ${await session.currentUrl()})`);
}

// --- flow helpers -------------------------------------------------------------

/** Fill the invite redemption form (code + email + 18+ attestation). */
async function fillInviteForm(browser, code, email) {
  await browser.navAndWait("/nl/invite");
  await browser.waitForHydration();
  await browser.typeVerified("#invite-code", code);
  await browser.typeVerified("#invite-email", email);
  await browser.checkVerified("#invite-age");
}

/** Submit the invite form and wait for the check-email page. */
async function submitInvite(browser) {
  await browser.waitFor("submit enabled", async () => {
    const disabled = await browser.session.exec(
      "const cb = arguments[arguments.length - 1];" +
        "cb(document.querySelector('form button[type=submit]')?.disabled ?? true);",
    );
    return disabled === false ? true : null;
  });
  const submit = await browser.session.findElement("form button[type=submit]");
  await browser.session.clickElement(submit);
  await browser.waitFor("check-email page", async () =>
    (await browser.session.currentUrl()).endsWith("/nl/check-email") ? true : null,
  );
}

/** Fill + save the bower sections the matching relies on (+ one photo). */
async function fillBower(browser, member, { withPhoto }) {
  // Identiteit — gender, pronouns, attraction (mutually eligible pair).
  await browser.selectVerified("#bower-gender", member.gender);
  await browser.typeVerified("#bower-pronouns", member.pronouns);
  await browser.clickChip(member.attraction);
  await browser.clickSectionSave("Identiteit");
  await browser.waitForSectionSaved("Identiteit");

  // Waar je naar zoekt — intent, birth year, city (same city → a why-bullet).
  await browser.selectVerified("#bower-intent", "relationship");
  await browser.typeVerified("#bower-birth-year", member.birthYear);
  await browser.typeVerified("#bower-city", member.city);
  await browser.clickSectionSave("Waar je naar zoekt");
  await browser.waitForSectionSaved("Waar je naar zoekt");

  // Jouw verhaal — the distinctive bio the partner's card is found by.
  await browser.typeVerified("#bower-bio", member.bio);
  await browser.clickSectionSave("Jouw verhaal");
  await browser.waitForSectionSaved("Jouw verhaal");

  // Foto's — one photo each, so the candidate cards carry a face.
  if (withPhoto) {
    await browser.waitFor("empty photos state", async () =>
      (await browser.bodyText()).includes("Nog geen foto's.") ? true : null,
    );
    await browser.uploadFile("#bower-photo-upload", FIXTURE);
    await browser.waitFor("photo rendered", async () => {
      try {
        await browser.session.findElement('img[alt="Foto 1"]');
        return true;
      } catch {
        return null;
      }
    });
    const photos = await browser.apiGet("/api/me/photos");
    if (photos.length !== 1) throw new Error(`expected 1 photo, got ${photos.length}`);
  }

  // The declarations the matching will rely on — verified server-side.
  const profile = await browser.apiGet("/api/me/profile");
  if (profile.gender !== member.gender || profile.intent !== "relationship") {
    throw new Error(`profile did not persist: ${JSON.stringify(profile).slice(0, 200)}`);
  }
  if (profile.birthYear !== Number(member.birthYear) || profile.city !== member.city) {
    throw new Error(`looking-for did not persist: ${JSON.stringify(profile).slice(0, 200)}`);
  }
}

/** The daily set contains exactly one card, for `needle` (the partner's bio). */
async function assertPartnerCard(browser, needle) {
  await browser.waitFor("introductions settled", async () => {
    const text = await browser.bodyText();
    return text.includes("Voorstellingen van vandaag") && !text.includes("Laden…") ? true : null;
  });
  const set = await browser.apiGet("/api/me/introductions/today");
  if (set.introductions.length !== 1) {
    throw new Error(
      `expected exactly 1 introduction (a two-person world), got ${set.introductions.length}`,
    );
  }
  const text = await browser.bodyText();
  if (!text.includes(needle)) {
    throw new Error(`the partner's card is not on the page (needle "${needle}" missing)`);
  }
  return set;
}

/** Click "Ja zeggen" on the card whose text contains `needle`. */
async function clickYesOnCard(browser, needle) {
  const out = await browser.session.exec(
    "const cb = arguments[arguments.length - 1];" +
      "const art = [...document.querySelectorAll('article')].find((a) => a.textContent.includes(arguments[0]));" +
      "if (art === undefined) { cb('no-card'); return; }" +
      "const btn = [...art.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Ja zeggen' && !b.disabled);" +
      "if (btn === undefined) { cb('no-enabled-button'); return; }" +
      "btn.click(); cb('ok');",
    [needle],
  );
  if (out !== "ok") throw new Error(`yes on the "${needle}" card: ${out}`);
}

// --- main ---------------------------------------------------------------------

/** Shared teardown: manifest + browser sessions + geckodriver. */
async function cleanup() {
  try {
    writeFileSync(
      join(OUT_DIR, "manifest.json"),
      JSON.stringify(
        {
          generatedAt: new Date().toISOString(),
          scenario: { anouk: ANOUK.email, bram: BRAM.email },
          database: TOUR_DB_NAME,
          shots: manifest,
        },
        null,
        2,
      ),
    );
    console.log(`manifest.json written (${manifest.length} shots)`);
  } catch (err) {
    console.error(`manifest write failed: ${err.message}`);
  }
  await resources.anoukSession?.delete().catch(() => undefined);
  await resources.bramSession?.delete().catch(() => undefined);
  for (const gecko of resources.geckos) gecko.child.kill("SIGTERM");
  await sleep(500);
  // Never leave a geckodriver (or its Firefox) orphaned.
  for (const gecko of resources.geckos) {
    if (gecko.child.exitCode === null) gecko.child.kill("SIGKILL");
  }
}

async function main() {
  mkdirSync(OUT_DIR, { recursive: true });
  console.log(`screenshot tour → ${OUT_DIR}`);

  // 0. A fresh database: exactly two members will exist, so the scheduler
  //    has no choice but to introduce each to the other. The e2e guard
  //    (loaded by the stack) allows this name.
  const require = createRequire(join(apiDir, "package.json"));
  const { Client } = require("pg");
  let dbCreated = false;
  for (const url of [ADMIN_DB_URL, ADMIN_DB_URL.replace(/\/postgres$/, "/bowerbird")]) {
    const admin = new Client({ connectionString: url });
    try {
      await admin.connect();
      await admin.query(`DROP DATABASE IF EXISTS ${TOUR_DB_NAME}`);
      await admin.query(`CREATE DATABASE ${TOUR_DB_NAME}`);
      await admin.end();
      dbCreated = true;
      break;
    } catch (err) {
      await admin.end().catch(() => {});
      if (url === ADMIN_DB_URL) continue;
      throw new Error(`could not create ${TOUR_DB_NAME}: ${err.message}`);
    }
  }
  if (!dbCreated) throw new Error("could not connect to Postgres to create the tour database");

  // The stack reads its env at module load — set it before the dynamic import.
  process.env.E2E_DATABASE_URL = TOUR_DB_URL;
  process.env.E2E_API_PORT = String(API_PORT);
  process.env.E2E_WEB_PORT = String(WEB_PORT);
  process.env.E2E_SMTP_PORT = String(SMTP_PORT);
  const { startStack } = await import("./stack.mjs");
  const stack = await startStack();
  stackStarted = true;
  const { webUrl, apiUrl, inboxFile, inviteCode: genesisCode } = stack;
  console.log(`stack ready: ${webUrl} (api ${apiUrl}), genesis invite ${genesisCode}`);

  const chromium = process.env.E2E_BROWSER === "chromium";
  let driverBin;
  if (chromium) {
    driverBin = resolveChromedriver();
    if (driverBin === null) {
      throw new Error("chromedriver not found (see apps/e2e/src/gecko.mjs)");
    }
  } else {
    driverBin = resolveGeckodriver();
    if (driverBin === null) throw new Error("geckodriver not found (see apps/e2e/src/gecko.mjs)");
  }
  const firefoxBin = resolveFirefoxBin() ?? "";
  const chromiumBin = resolveChromiumBin() ?? "";
  const browser = chromium ? "chromium" : "firefox";

  // Two independent browser sessions = two cookie jars = two members.
  // Each WebDriver instance drives exactly one browser, so each member
  // gets its own driver process (second port).
  const geckoA = await startWebDriver({ port: GECKO_PORT, binary: driverBin });
  const geckoB = await startWebDriver({ port: GECKO_PORT + 1, binary: driverBin });
  resources.geckos.push(geckoA, geckoB);
  console.log(`drivers ready: ${geckoA.url}, ${geckoB.url}`);

  resources.anoukSession = await WebDriverSession.create({
    driverUrl: geckoA.url,
    browser,
    firefoxBin,
    chromiumBin,
    cdpPort: GECKO_PORT + 100,
  });
  resources.bramSession = await WebDriverSession.create({
    driverUrl: geckoB.url,
    browser,
    firefoxBin,
    chromiumBin,
    cdpPort: GECKO_PORT + 101,
  });
  const anoukSession = resources.anoukSession;
  const bramSession = resources.bramSession;
  const anouk = new Browser(anoukSession, webUrl);
  const bram = new Browser(bramSession, webUrl);
  // Deterministic viewport for every shot (best effort — the manifest
  // records the dimensions that actually came out).
  for (const s of [anoukSession, bramSession]) {
    await s.setWindowSize(1280, 900).catch(() => undefined);
  }

  try {
    // === Part 1 — the public happy flows (signed out) =====================
    console.log("\n— part 1: public pages (signed out) —");

    await anouk.navAndWait("/nl");
    await anouk.waitForHydration();
    await shot(anoukSession, "01-landing-nl.png", {
      title: "Landing page (nl) — the pitch and the two doors",
      who: "signed out",
      url: "/nl",
      assert: async () => {
        const h1 = await h1Text(anoukSession);
        if (h1 !== "Een dating community zonder spelletjes") return null;
        return "h1 = 'Een dating community zonder spelletjes'";
      },
    });

    await anouk.navAndWait("/nl/funding");
    await anouk.waitForHydration();
    await shot(anoukSession, "02-funding-nl.png", {
      title: "Funding & Promises — how the vzw is financed, no feature gating",
      who: "signed out",
      url: "/nl/funding",
      assert: async () => {
        const h1 = await h1Text(anoukSession);
        if (h1 !== "Financiering & beloften") return null;
        return "h1 = 'Financiering & beloften'";
      },
    });

    await anouk.navAndWait("/nl/safety");
    await anouk.waitForHydration();
    await shot(anoukSession, "03-safety-nl.png", {
      title: "Safety & support — reporting, blocking, resources",
      who: "signed out",
      url: "/nl/safety",
      assert: async () => {
        const h1 = await h1Text(anoukSession);
        if (h1 !== "Safety & support") return null;
        return "h1 = 'Safety & support'";
      },
    });

    await anouk.navAndWait("/nl/guidelines");
    await anouk.waitForHydration();
    await shot(anoukSession, "04-guidelines-nl.png", {
      title: "Community guidelines",
      who: "signed out",
      url: "/nl/guidelines",
      assert: async () => {
        const h1 = await h1Text(anoukSession);
        if (h1 !== "Gedragsregels") return null;
        return "h1 = 'Gedragsregels'";
      },
    });

    // === Part 2 — Anouk joins with the genesis invite ======================
    console.log("\n— part 2: Anouk joins (genesis invite → magic link) —");

    await fillInviteForm(anouk, genesisCode, ANOUK.email);
    await shot(anoukSession, "05-invite-filled-anouk.png", {
      title: "Invite redemption — code + email + 18+ attestation",
      who: ANOUK.name,
      url: "/nl/invite",
      assert: async () => {
        const values = await anoukSession.exec(
          "const cb = arguments[arguments.length - 1];" +
            "cb([document.querySelector('#invite-code')?.value, document.querySelector('#invite-email')?.value, document.querySelector('#invite-age')?.checked]);",
        );
        if (values[0] !== genesisCode || values[1] !== ANOUK.email || values[2] !== true) {
          throw new Error(`form values: ${JSON.stringify(values)}`);
        }
        return `#invite-code=${genesisCode}, #invite-email=${ANOUK.email}, 18+ checked`;
      },
    });
    await submitInvite(anouk);
    await anouk.waitForHydration();
    await shot(anoukSession, "06-check-email.png", {
      title: "Check your mailbox — the link is on its way (no account-existence leak)",
      who: ANOUK.name,
      url: "/nl/check-email",
      assert: async () => {
        const text = await anouk.bodyText();
        if (!text.includes("Check je mailbox")) throw new Error("check-email heading missing");
        return "page shows 'Check je mailbox'";
      },
    });

    const anoukLink = await magicLinkFor(inboxFile, ANOUK.email);
    await openMagicLinkLanding(anoukSession, anoukLink);
    await shot(anoukSession, "07-magic-link-landing.png", {
      title: "The magic-link confirmation page (scanner-safe: the POST signs in)",
      who: ANOUK.name,
      url: "/api/auth/magic-link/…",
      assert: async () => {
        const url = await anoukSession.currentUrl();
        if (!url.includes("/api/auth/magic-link/")) throw new Error(`not on the landing: ${url}`);
        await anoukSession.findElement("form button[type=submit]"); // throws when absent
        return "confirmation page rendered with its single confirm button";
      },
    });
    await confirmMagicLink(anoukSession, anouk, webUrl);

    // Fixture (documented, not a product change): the invite bank accrues
    // 2/month capped at 5 (spec §3.1) and *starts at 0* — a day-one member
    // genuinely cannot invite anyone yet (the create button is correctly
    // disabled; the tour discovered this the hard way). Backdate Anouk's
    // account one month+ so the member-to-member invite beat below can run.
    {
      const admin = new Client({ connectionString: TOUR_DB_URL });
      await admin.connect();
      const updated = await admin.query(
        "UPDATE users SET created_at = now() - interval '40 days' WHERE email = $1",
        [ANOUK.email],
      );
      await admin.end();
      if (updated.rowCount !== 1) {
        throw new Error(`backdate fixture: ${updated.rowCount} user row(s) updated`);
      }
    }

    await anouk.navAndWait("/nl/account");
    await anouk.waitFor("bower CTA", async () =>
      (await anouk.bodyText()).includes("Open je bower") ? true : null,
    );
    await anouk.waitFor("invite balance settled", async () =>
      (await anouk.bodyText()).includes("van de 5 uitnodigingen beschikbaar") ? true : null,
    );
    await anouk.waitForHydration();
    await shot(anoukSession, "08-account-anouk.png", {
      title: "Account — the bower CTA and the invite budget (2/month, cap 5)",
      who: ANOUK.name,
      url: "/nl/account",
      // Shot at the top of the page (the CTA); the budget section is
      // asserted here and shown scrolled-into-view in shot 09.
      assert: async () => {
        const text = await anouk.bodyText();
        if (!text.includes("Open je bower")) throw new Error("bower CTA missing");
        if (!text.includes("Jouw uitnodigingen")) throw new Error("invite section missing");
        if (!text.includes("2 van de 5 uitnodigingen beschikbaar")) {
          throw new Error("the backdated bank (2 available) is not shown");
        }
        return "page shows 'Open je bower' + 'Jouw uitnodigingen' + '2 van de 5'";
      },
    });

    // Anouk invites Bram — the member-to-member invite happy flow.
    await anouk.clickChip("Nieuwe uitnodiging");
    await anouk.waitFor("invite created", async () =>
      (await anouk.bodyText()).includes("Je uitnodiging staat klaar") ? true : null,
    );
    const accountText = await anouk.bodyText();
    const codeMatch = /([A-Z0-9]{4}-){3}[A-Z0-9]{4}/.exec(accountText);
    if (codeMatch === null) throw new Error("no formatted invite code in the account text");
    const bramCode = codeMatch[0].replaceAll("-", "");
    await shot(anoukSession, "09-invite-created.png", {
      title: "Anouk creates Bram's invite — single-use code, shown once",
      who: ANOUK.name,
      url: "/nl/account",
      // The invite section sits below the fold on the account page —
      // scroll to it so the shot actually shows the created code.
      scrollHeading: "Jouw uitnodigingen",
      assert: async () => {
        const text = await anouk.bodyText();
        if (!text.includes("Je uitnodiging staat klaar")) throw new Error("created banner missing");
        if (!text.includes(codeMatch[0])) throw new Error("code not visible");
        return `single-use code ${codeMatch[0]} shown once`;
      },
    });

    // === Part 3 — Anouk fills her bower ====================================
    console.log("\n— part 3: Anouk's bower (six sections, four saved) —");

    await anouk.navAndWait("/nl/bower");
    await anouk.waitFor("section headings", async () =>
      (
        await anoukSession.exec(
          "const cb = arguments[arguments.length - 1];" +
            "cb([...document.querySelectorAll('h2')].map((h) => h.textContent.trim()));",
        )
      ).includes("Identiteit")
        ? true
        : null,
    );
    await shot(anoukSession, "10-bower-top-anouk.png", {
      title: "The bower — section-wise profile, no completeness metric",
      who: ANOUK.name,
      url: "/nl/bower",
      assert: async () => {
        const headings = await anoukSession.exec(
          "const cb = arguments[arguments.length - 1];" +
            "cb([...document.querySelectorAll('h2')].map((h) => h.textContent.trim()));",
        );
        const six = [
          "Identiteit",
          "Waar je naar zoekt",
          "Jouw verhaal",
          "Foto's",
          "Dealbreakers",
          "Waarden & tempo",
        ];
        for (const h of six) if (!headings.includes(h)) throw new Error(`missing heading ${h}`);
        return "all six section headings rendered";
      },
    });

    await fillBower(anouk, ANOUK, { withPhoto: true });
    await shot(anoukSession, "11-bower-identity-anouk.png", {
      title: "Bower · Identiteit — woman, she/her, attracted to men (saved)",
      who: ANOUK.name,
      url: "/nl/bower",
      scrollHeading: "Identiteit",
      assert: async () => {
        const out = await anoukSession.exec(
          "const cb = arguments[arguments.length - 1];" +
            "const h = [...document.querySelectorAll('h2')].find((x) => x.textContent.trim() === 'Identiteit');" +
            "const card = h.closest('section');" +
            "cb([document.querySelector('#bower-gender')?.value, card.textContent.includes('Opgeslagen'), document.querySelector('#bower-pronouns')?.value]);",
        );
        if (out[0] !== "woman" || out[1] !== true || out[2] !== "she/her") {
          throw new Error(`identity section state: ${JSON.stringify(out)}`);
        }
        return "gender=woman, pronouns=she/her, section saved";
      },
    });
    await shot(anoukSession, "12-bower-looking-anouk.png", {
      title: "Bower · Waar je naar zoekt — relationship, 1992, Antwerpen (saved)",
      who: ANOUK.name,
      url: "/nl/bower",
      scrollHeading: "Waar je naar zoekt",
      assert: async () => {
        const profile = await anouk.apiGet("/api/me/profile");
        if (
          profile.intent !== "relationship" ||
          profile.birthYear !== 1992 ||
          profile.city !== "Antwerpen"
        ) {
          throw new Error(`API profile: ${JSON.stringify(profile).slice(0, 200)}`);
        }
        const saved = await anoukSession.exec(
          "const cb = arguments[arguments.length - 1];" +
            "const h = [...document.querySelectorAll('h2')].find((x) => x.textContent.trim() === 'Waar je naar zoekt');" +
            "cb(h.closest('section').textContent.includes('Opgeslagen'));",
        );
        if (saved !== true) throw new Error("section not marked saved");
        return "API: intent=relationship, birthYear=1992, city=Antwerpen; section saved";
      },
    });
    await shot(anoukSession, "13-bower-story-anouk.png", {
      title: "Bower · Jouw verhaal — the bio (saved)",
      who: ANOUK.name,
      url: "/nl/bower",
      scrollHeading: "Jouw verhaal",
      assert: async () => {
        const profile = await anouk.apiGet("/api/me/profile");
        if (profile.bio !== ANOUK.bio) throw new Error(`bio is "${profile.bio}"`);
        return "bio persisted verbatim";
      },
    });
    await shot(anoukSession, "14-bower-photos-anouk.png", {
      title: "Bower · Foto's — uploaded, re-encoded (resized, EXIF stripped)",
      who: ANOUK.name,
      url: "/nl/bower",
      scrollHeading: "Foto's",
      assert: async () => {
        const photos = await anouk.apiGet("/api/me/photos");
        if (photos.length !== 1 || photos[0].width !== 1600) {
          throw new Error(`photos: ${JSON.stringify(photos).slice(0, 200)}`);
        }
        return `1 photo, re-encoded to ${photos[0].width}px wide`;
      },
    });

    // === Part 4 — Bram joins with Anouk's invite ===========================
    console.log("\n— part 4: Bram joins (Anouk's invite → magic link) —");

    await fillInviteForm(bram, bramCode, BRAM.email);
    await shot(bramSession, "15-invite-filled-bram.png", {
      title: "Bram redeems Anouk's single-use invite",
      who: BRAM.name,
      url: "/nl/invite",
      assert: async () => {
        const values = await bramSession.exec(
          "const cb = arguments[arguments.length - 1];" +
            "cb([document.querySelector('#invite-code')?.value, document.querySelector('#invite-email')?.value]);",
        );
        if (values[0] !== bramCode || values[1] !== BRAM.email) {
          throw new Error(`form values: ${JSON.stringify(values)}`);
        }
        return `#invite-code=${bramCode}, #invite-email=${BRAM.email}`;
      },
    });
    await submitInvite(bram);

    const bramLink = await magicLinkFor(inboxFile, BRAM.email);
    await openMagicLinkLanding(bramSession, bramLink);
    await confirmMagicLink(bramSession, bram, webUrl);
    await bram.navAndWait("/nl/account");
    await bram.waitFor("account settled", async () =>
      (await bram.bodyText()).includes("Open je bower") ? true : null,
    );
    await bram.waitForHydration();

    // === Part 5 — Bram fills his bower (both bows exist before any set) ====
    console.log("\n— part 5: Bram's bower —");

    await bram.navAndWait("/nl/bower");
    await bram.waitFor("section headings", async () =>
      (
        await bramSession.exec(
          "const cb = arguments[arguments.length - 1];" +
            "cb([...document.querySelectorAll('h2')].map((h) => h.textContent.trim()));",
        )
      ).includes("Identiteit")
        ? true
        : null,
    );
    await fillBower(bram, BRAM, { withPhoto: true });
    await shot(bramSession, "16-bower-identity-bram.png", {
      title: "Bower · Identiteit — man, he/him, attracted to women (saved)",
      who: BRAM.name,
      url: "/nl/bower",
      scrollHeading: "Identiteit",
      assert: async () => {
        const out = await bramSession.exec(
          "const cb = arguments[arguments.length - 1];" +
            "const h = [...document.querySelectorAll('h2')].find((x) => x.textContent.trim() === 'Identiteit');" +
            "const card = h.closest('section');" +
            "cb([document.querySelector('#bower-gender')?.value, card.textContent.includes('Opgeslagen'), document.querySelector('#bower-pronouns')?.value]);",
        );
        if (out[0] !== "man" || out[1] !== true || out[2] !== "he/him") {
          throw new Error(`identity section state: ${JSON.stringify(out)}`);
        }
        return "gender=man, pronouns=he/him, section saved";
      },
    });

    // === Part 6 — Anouk's daily set: exactly Bram ==========================
    console.log("\n— part 6: Anouk sees Bram (first introductions visit) —");

    await anouk.navAndWait("/nl/introductions");
    await anouk.waitForHydration();
    const anoukSet = await assertPartnerCard(anouk, BRAM.needle);
    const whyKeys = anoukSet.introductions[0].why.map((w) => w.key).join(", ");
    await shot(anoukSession, "17-introductions-anouk.png", {
      title: `Anouk's daily set — one card: Bram, with the why (${whyKeys})`,
      who: ANOUK.name,
      url: "/nl/introductions",
      assert: async () => {
        const text = await anouk.bodyText();
        if (!text.includes(BRAM.needle)) throw new Error("Bram's card missing");
        if (!text.includes("Jullie zitten beiden in Antwerpen")) {
          throw new Error("the same-city why-bullet is missing");
        }
        return "card shows Bram's bio + the same-city why-bullet";
      },
    });

    await clickYesOnCard(anouk, BRAM.needle);
    await anouk.waitFor("pending state", async () =>
      (await anouk.bodyText()).includes("Je hebt ja gezegd") ? true : null,
    );
    await shot(anoukSession, "18-intro-pending-anouk.png", {
      title: "Anouk said yes — pending, with the honest expiry (no pressure, no reveal)",
      who: ANOUK.name,
      url: "/nl/introductions",
      assert: async () => {
        const set = await anouk.apiGet("/api/me/introductions/today");
        if (set.outgoingInterestUsed !== true || set.pendingInterest === null) {
          throw new Error(`set state: ${JSON.stringify(set).slice(0, 200)}`);
        }
        const text = await anouk.bodyText();
        if (!text.includes("Je hebt ja gezegd")) throw new Error("pending banner missing");
        return "API: outgoingInterestUsed=true, pendingInterest set; banner shown";
      },
    });

    // === Part 7 — Bram's daily set: exactly Anouk; the mutual yes = match ===
    console.log("\n— part 7: Bram sees Anouk and says yes (the match) —");

    await bram.navAndWait("/nl/introductions");
    await bram.waitForHydration();
    await assertPartnerCard(bram, ANOUK.needle);
    await shot(bramSession, "19-introductions-bram.png", {
      title: "Bram's daily set — one card: Anouk (same city, same intent)",
      who: BRAM.name,
      url: "/nl/introductions",
      assert: async () => {
        const text = await bram.bodyText();
        if (!text.includes(ANOUK.needle)) throw new Error("Anouk's card missing");
        return "card shows Anouk's bio";
      },
    });

    await clickYesOnCard(bram, ANOUK.needle);
    await bram.waitFor("match state", async () =>
      (await bram.bodyText()).includes("Jullie hebben beide ja gezegd") ? true : null,
    );
    await shot(bramSession, "20-match-bram.png", {
      title: "The mutual yes — a match, and the conversation opens with it",
      who: BRAM.name,
      url: "/nl/introductions",
      assert: async () => {
        const matches = await bram.apiGet("/api/me/matches");
        if (matches.matches.length !== 1) {
          throw new Error(`expected 1 match, got ${matches.matches.length}`);
        }
        const text = await bram.bodyText();
        if (!text.includes("Jouw matches")) throw new Error("matches section missing");
        return "API: 1 match; page shows 'Jouw matches'";
      },
    });

    // Bram opens the conversation — the shared-prompt opener is the scaffold.
    // (The matches section renders before the conversations query settles —
    // the link only appears once it does.)
    await bram.waitFor("conversation link", async () => {
      const present = await bramSession.exec(
        "const cb = arguments[arguments.length - 1];" +
          "cb([...document.querySelectorAll('a')].some((x) => x.textContent.trim() === 'Open gesprek'));",
      );
      return present === true ? true : null;
    });
    await bram.clickLink("Open gesprek");
    await bram.waitFor("conversation thread", async () =>
      (await bram.bodyText()).includes("Jullie opener") ? true : null,
    );
    await bram.waitForHydration();
    const bramConv = (await bram.apiGet("/api/me/conversations")).conversations[0];
    await shot(bramSession, "21-conversation-opener-bram.png", {
      title: `The conversation — the shared-prompt opener (${bramConv.prompt?.key ?? "none"})`,
      who: BRAM.name,
      url: `/nl/conversations/${bramConv.id}`,
      assert: async () => {
        const text = await bram.bodyText();
        if (!text.includes("Jullie opener")) throw new Error("opener missing");
        if (!text.includes("Berichten")) throw new Error("messages section missing");
        return "opener ('Jullie opener') + message list rendered";
      },
    });

    await bram.typeVerified("#message-body", MESSAGE);
    const sendButton = await bramSession.exec(
      "const cb = arguments[arguments.length - 1];" +
        "const btn = [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Versturen' && !b.disabled);" +
        "if (btn === undefined) { cb('missing'); return; } btn.click(); cb('ok');",
    );
    if (sendButton !== "ok") throw new Error(`send button: ${sendButton}`);
    await bram.waitFor("message rendered", async () =>
      (await bram.bodyText()).includes(MESSAGE) ? true : null,
    );
    await shot(bramSession, "22-message-sent-bram.png", {
      title: "Bram's first message — sent, no read receipts, no typing indicators",
      who: BRAM.name,
      url: `/nl/conversations/${bramConv.id}`,
      assert: async () => {
        const msgs = await bram.apiGet(`/api/me/conversations/${bramConv.id}/messages`);
        if (msgs.messages.length !== 1 || msgs.messages[0].body !== MESSAGE) {
          throw new Error(`messages: ${JSON.stringify(msgs).slice(0, 200)}`);
        }
        return "API: exactly 1 message with the sent body; rendered in the thread";
      },
    });

    // === Part 8 — Anouk receives: the match, the list, the thread ===========
    console.log("\n— part 8: Anouk receives the match and the message —");

    await anouk.navAndWait("/nl/introductions");
    await anouk.waitForHydration();
    await anouk.waitFor("matched closure", async () =>
      (await anouk.bodyText()).includes("Jullie hebben beide ja gezegd") ? true : null,
    );
    await shot(anoukSession, "23-match-anouk.png", {
      title: "Anouk's introductions page closes as matched — 'ze staan hieronder'",
      who: ANOUK.name,
      url: "/nl/introductions",
      assert: async () => {
        const set = await anouk.apiGet("/api/me/introductions/today");
        if (set.closure?.outcome !== "matched") {
          throw new Error(`closure: ${JSON.stringify(set.closure)}`);
        }
        const text = await anouk.bodyText();
        if (!text.includes("Jouw matches")) throw new Error("matches section missing");
        return "API: closure=matched; page shows the match + 'Open gesprek'";
      },
    });

    await anouk.navAndWait("/nl/conversations");
    await anouk.waitFor("conversation list", async () =>
      (await anouk.bodyText()).includes("Open gesprek") ? true : null,
    );
    await anouk.waitForHydration();
    await shot(anoukSession, "24-conversations-list-anouk.png", {
      title: "Anouk's conversations — one thread, no counters, no activity pressure",
      who: ANOUK.name,
      url: "/nl/conversations",
      assert: async () => {
        const convs = await anouk.apiGet("/api/me/conversations");
        if (convs.conversations.length !== 1) {
          throw new Error(`expected 1 conversation, got ${convs.conversations.length}`);
        }
        const text = await anouk.bodyText();
        if (!text.includes("Gesprekken")) throw new Error("list heading missing");
        return "API: 1 conversation; list rendered";
      },
    });

    await anouk.clickLink("Open gesprek");
    await anouk.waitFor("thread", async () =>
      (await anouk.bodyText()).includes("Berichten") ? true : null,
    );
    await anouk.waitForHydration();
    await anouk.waitFor("Bram's message visible", async () =>
      (await anouk.bodyText()).includes(MESSAGE) ? true : null,
    );
    await shot(anoukSession, "25-conversation-anouk.png", {
      title: "Anouk's thread — Bram's message ('Je match'), the opener above it",
      who: ANOUK.name,
      url: `/nl/conversations/${bramConv.id}`,
      assert: async () => {
        const text = await anouk.bodyText();
        if (!text.includes(MESSAGE)) throw new Error("Bram's message not rendered");
        if (!text.includes("Je match")) throw new Error("sender label missing");
        return "Bram's message rendered with the 'Je match' label";
      },
    });

    console.log("\n— tour complete —");
  } catch (err) {
    console.error(err instanceof Error ? (err.stack ?? err.message) : String(err));
    process.exitCode = 1;
  }
  await cleanup();
  await shutdownAndExit(process.exitCode ?? 0);
}

main().catch(async (err) => {
  console.error(err instanceof Error ? (err.stack ?? err.message) : String(err));
  await cleanup().catch(() => undefined);
  await shutdownAndExit(1);
});
