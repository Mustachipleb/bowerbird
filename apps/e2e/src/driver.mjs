// A minimal W3C WebDriver client + the browser helpers the suite needs —
// the same wait/retry patterns the proven local Firefox harness used
// (geckodriver drops the first navigation after a 302 chain; React re-renders
// can swallow a typed value). Dependency-free: plain fetch against the
// geckodriver endpoint.
const ELEMENT_KEY = "element-6066-11e4-a52e-4f735466cecf";

/** Thin W3C WebDriver session over geckodriver or chromedriver. */
export class WebDriverSession {
  #baseUrl;
  #sessionId = null;
  /** CDP port for screenshots on the chromium backend (chromedriver has
   *  no screenshot command); null on the firefox backend. */
  #cdpPort = null;

  constructor(baseUrl, cdpPort = null) {
    this.#baseUrl = baseUrl.replace(/\/$/, "");
    this.#cdpPort = cdpPort;
  }

  async #req(method, path, body) {
    const res = await fetch(`${this.#baseUrl}${path}`, {
      method,
      headers: { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(30_000),
    });
    const text = await res.text();
    let json;
    try {
      json = JSON.parse(text);
    } catch {
      throw new Error(`${method} ${path} -> HTTP ${res.status}: ${text.slice(0, 160)}`);
    }
    const nested = json.value;
    if (
      res.status >= 400 ||
      json.error !== undefined ||
      (nested !== null && typeof nested === "object" && nested.error !== undefined)
    ) {
      const detail = nested?.message ?? json.message ?? text.slice(0, 160);
      throw new Error(`${method} ${path}: ${nested?.error ?? json.error ?? "http"}: ${detail}`);
    }
    return json;
  }

  static async create({
    driverUrl,
    browser = "firefox",
    firefoxBin = "",
    chromiumBin = "",
    cdpPort = null,
  }) {
    const session = new WebDriverSession(driverUrl, browser === "chromium" ? cdpPort : null);
    let capabilities;
    if (browser === "chromium") {
      // chromedriver backend (flake dev shell ships a version-matched
      // chromium + chromedriver pair). Headless + no-sandbox: containers
      // and NixOS dev shells run without a user namespace sandbox.
      const args = [
        "--headless=new",
        "--no-sandbox",
        "--disable-gpu",
        "--disable-dev-shm-usage",
      ];
      if (chromiumBin.length > 0) args.push(`--binary=${chromiumBin}`);
      // chromedriver has no screenshot command; when a CDP port is given
      // the browser also listens for DevTools so the tour can capture
      // screenshots over it (dependency-free — Node's built-in WebSocket).
      if (cdpPort !== null) args.push(`--remote-debugging-port=${cdpPort}`);
      capabilities = {
        alwaysMatch: {
          browserName: "chrome",
          acceptInsecureCerts: true,
          "goog:chromeOptions": { args },
        },
        firstMatch: [{}],
      };
    } else {
      const firefoxOptions = { args: ["-headless"] };
      if (firefoxBin.length > 0) {
        firefoxOptions.binary = firefoxBin;
      }
      capabilities = {
        alwaysMatch: {
          browserName: "firefox",
          acceptInsecureCerts: true,
          "moz:firefoxOptions": firefoxOptions,
        },
        firstMatch: [{}],
      };
    }
    const json = await session.#req("POST", "/session", { capabilities });
    // geckodriver shapes vary by version: top-level sessionId, or value.sessionId.
    const sessionId =
      json.sessionId ??
      (json.value !== null && typeof json.value === "object" ? json.value.sessionId : undefined);
    if (typeof sessionId !== "string") {
      throw new Error(`newSession returned no sessionId: ${JSON.stringify(json).slice(0, 200)}`);
    }
    session.#sessionId = sessionId;
    return session;
  }

  get sessionId() {
    if (this.#sessionId === null) throw new Error("session not created");
    return this.#sessionId;
  }

  async delete() {
    await this.#req("DELETE", `/session/${this.sessionId}`);
    this.#sessionId = null;
  }

  async navigate(url) {
    await this.#req("POST", `/session/${this.sessionId}/url`, { url });
  }

  async currentUrl() {
    const json = await this.#req("GET", `/session/${this.sessionId}/url`);
    return String(json.value ?? "");
  }

  /** CSS selector → element reference; throws when absent. */
  async findElement(css) {
    const json = await this.#req("POST", `/session/${this.sessionId}/element`, {
      using: "css selector",
      value: css,
    });
    const value = json.value !== null && typeof json.value === "object" ? json.value : json;
    const ref = value[ELEMENT_KEY];
    if (typeof ref !== "string") {
      throw new Error(
        `findElement(${css}) returned no element ref: ${JSON.stringify(json).slice(0, 160)}`,
      );
    }
    return ref;
  }

  async clickElement(ref) {
    await this.#req("POST", `/session/${this.sessionId}/element/${ref}/click`, {});
  }

  /**
   * Set an input's value. For file inputs this is the local file path
   * (geckodriver resolves it on this machine).
   */
  async setElementValue(ref, value) {
    await this.#req("POST", `/session/${this.sessionId}/element/${ref}/value`, { text: value });
  }

  /**
   * Run an async script in the page. The last argument is always the callback:
   *   session.exec("const cb = arguments[arguments.length - 1]; cb(1 + 1);")
   */
  async exec(script, args = []) {
    const json = await this.#req("POST", `/session/${this.sessionId}/execute/async`, {
      script,
      args,
    });
    return json.value;
  }

  /**
   * Synchronous script execution (no callback) — e.g. injecting axe-core.
   * W3C path is `/execute/sync` (geckodriver 405s on the legacy `/execute`).
   */
  async runScript(script, args = []) {
    const json = await this.#req("POST", `/session/${this.sessionId}/execute/sync`, {
      script,
      args,
    });
    return json.value;
  }

  /**
   * A viewport screenshot of the current page as raw PNG bytes.
   * - chromium backend (with a CDP port): chromedriver has no screenshot
   *   command, so capture over DevTools — fetch the page target's
   *   websocket URL, `Page.captureScreenshot`, close. Dependency-free
   *   (Node's built-in WebSocket).
   * - firefox backend: the W3C spec says `POST /session/:id/screenshot`,
   *   but geckodriver 0.36.0 answers 405 to POST and 200 to GET
   *   (verified empirically) — so try POST first and fall back to GET.
   * Used by the screenshot tour (src/screenshot-tour.mjs); the suite
   * itself does not need it.
   */
  async screenshot() {
    let value;
    if (this.#cdpPort !== null) {
      value = await this.#cdpScreenshot();
    } else {
      let json;
      try {
        json = await this.#req("POST", `/session/${this.sessionId}/screenshot`, {});
      } catch (err) {
        if (!String(err.message).includes("405")) throw err;
        json = await this.#req("GET", `/session/${this.sessionId}/screenshot`);
      }
      value = json.value ?? json;
    }
    if (typeof value !== "string" || value.length === 0) {
      throw new Error(`screenshot returned no image data: ${JSON.stringify(value).slice(0, 160)}`);
    }
    return Buffer.from(value, "base64");
  }

  /** One CDP request/response round over a fresh websocket. */
  async #cdpScreenshot() {
    const res = await fetch(`http://127.0.0.1:${this.#cdpPort}/json`, {
      signal: AbortSignal.timeout(5_000),
    });
    const targets = await res.json();
    const page = targets.find((target) => target.type === "page");
    if (page === undefined || typeof page.webSocketDebuggerUrl !== "string") {
      throw new Error(`no CDP page target on :${this.#cdpPort}`);
    }
    const ws = new WebSocket(page.webSocketDebuggerUrl);
    try {
      const data = await new Promise((resolveCdp, rejectCdp) => {
        const timer = setTimeout(() => rejectCdp(new Error("CDP screenshot timed out")), 15_000);
        ws.onopen = () => {
          ws.send(
            JSON.stringify({ id: 1, method: "Page.captureScreenshot", params: { format: "png" } }),
          );
        };
        ws.onmessage = (event) => {
          const message = JSON.parse(String(event.data));
          if (message.id !== 1) return;
          clearTimeout(timer);
          if (message.error !== undefined) {
            rejectCdp(new Error(`CDP: ${message.error.message}`));
          } else {
            resolveCdp(message.result?.data);
          }
        };
        ws.onerror = () => {
          clearTimeout(timer);
          rejectCdp(new Error("CDP websocket error"));
        };
      });
      return data;
    } finally {
      ws.close();
    }
  }

  /** Best-effort viewport sizing for deterministic screenshots. */
  async setWindowSize(width, height) {
    await this.#req("POST", `/session/${this.sessionId}/window/rect`, { width, height });
  }
}

/**
 * The helpers the suite shares — ported from the proven local harness:
 * every interaction verifies the outcome and retries, because geckodriver
 * + React re-renders make single-shot commands flaky.
 */
export class Browser {
  #session;
  #baseUrl;

  /** `baseUrl` is the app origin (for navAndWait with path suffixes). */
  constructor(session, baseUrl) {
    this.#session = session;
    this.#baseUrl = baseUrl.replace(/\/$/, "");
  }

  get session() {
    return this.#session;
  }

  /** Poll `fn` until it returns truthy (or throws nothing-and-returns-value). */
  async waitFor(label, fn, timeoutMs = 20_000) {
    const deadline = Date.now() + timeoutMs;
    let lastErr;
    while (Date.now() < deadline) {
      try {
        const value = await fn();
        if (value) return value;
      } catch (err) {
        lastErr = err;
      }
      await new Promise((r) => setTimeout(r, 300));
    }
    throw new Error(
      `timeout waiting for ${label}${lastErr !== undefined ? ` (last error: ${lastErr.message ?? lastErr})` : ""}`,
    );
  }

  /** React has attached its event listeners (the SPA is interactive). */
  async hydrated() {
    return this.#session.exec(
      "const cb = arguments[arguments.length - 1];" +
        "cb(Object.keys(document).some((k) => k.startsWith('_reactListening')));",
    );
  }

  async waitForHydration(timeoutMs) {
    await this.waitFor("react event listeners attached", () => this.hydrated(), timeoutMs);
  }

  /**
   * Navigate and wait until the URL ends with `suffix`, re-issuing the
   * Navigate every ~2s: geckodriver sometimes drops the navigation that
   * immediately follows a 302 redirect chain (the magic link). `suffix` is
   * an absolute URL or a path resolved against the app origin.
   */
  async navAndWait(suffix, timeoutMs = 20_000) {
    const url = suffix.startsWith("http") ? suffix : `${this.#baseUrl}${suffix}`;
    const deadline = Date.now() + timeoutMs;
    let lastNav = 0;
    while (Date.now() < deadline) {
      if (Date.now() - lastNav > 2000) {
        await this.#session.navigate(url);
        lastNav = Date.now();
      }
      if ((await this.#session.currentUrl()).endsWith(suffix)) return;
      await new Promise((r) => setTimeout(r, 300));
    }
    throw new Error(
      `timeout navigating to ${suffix} (stuck at ${await this.#session.currentUrl()})`,
    );
  }

  /** Wait until `css` matches an element (up to 10s) — pages render after hydration. */
  async waitForElement(css, timeoutMs = 10_000) {
    await this.waitFor(
      `element ${css}`,
      async () => {
        try {
          await this.#session.findElement(css);
          return true;
        } catch {
          return null;
        }
      },
      timeoutMs,
    );
  }

  /** Type into an input and verify the value stuck (React re-renders). */
  async typeVerified(css, value) {
    await this.waitForElement(css);
    for (let attempt = 0; attempt < 6; attempt += 1) {
      const ref = await this.#session.findElement(css);
      await this.#session.setElementValue(ref, value);
      const actual = await this.#session.exec(
        "const cb = arguments[arguments.length - 1]; cb(document.querySelector(arguments[0]).value);",
        [css],
      );
      if (actual === value) return;
      await new Promise((r) => setTimeout(r, 400));
    }
    throw new Error(`typing "${value}" into ${css} did not stick`);
  }

  /** Set a <select> value and fire its change event (React listens to that). */
  async selectVerified(css, value) {
    await this.waitForElement(css);
    for (let attempt = 0; attempt < 6; attempt += 1) {
      await this.#session.exec(
        "const cb = arguments[arguments.length - 1];" +
          "const el = document.querySelector(arguments[0]);" +
          "el.value = arguments[1];" +
          "el.dispatchEvent(new Event('change', { bubbles: true }));" +
          "cb('ok');",
        [css, value],
      );
      await new Promise((r) => setTimeout(r, 300));
      const actual = await this.#session.exec(
        "const cb = arguments[arguments.length - 1]; cb(document.querySelector(arguments[0]).value);",
        [css],
      );
      if (actual === value) return;
    }
    throw new Error(`select ${css} did not stick at "${value}"`);
  }

  /** Click a checkbox until it is actually checked. */
  async checkVerified(css) {
    await this.waitForElement(css);
    for (let attempt = 0; attempt < 6; attempt += 1) {
      const ref = await this.#session.findElement(css);
      await this.#session.clickElement(ref);
      await new Promise((r) => setTimeout(r, 300));
      const checked = await this.#session.exec(
        "const cb = arguments[arguments.length - 1]; cb(document.querySelector(arguments[0]).checked);",
        [css],
      );
      if (checked === true) return;
    }
    throw new Error(`checkbox ${css} did not stay checked`);
  }

  async bodyText() {
    return this.#session.exec(
      "const cb = arguments[arguments.length - 1]; cb(document.body.innerText);",
    );
  }

  /** Click the button/chip whose accessible text is exactly `label`. */
  async clickChip(label) {
    const out = await this.#session.exec(
      "const cb = arguments[arguments.length - 1];" +
        "const btn = [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === arguments[0]);" +
        "if (btn && !btn.disabled) { btn.click(); cb('ok'); } else cb('missing-or-disabled');",
      [label],
    );
    if (out !== "ok") throw new Error(`chip "${label}" ${out}`);
  }

  /** Click a link whose text is exactly `label` (react-router <Link> → <a>). */
  async clickLink(label) {
    const out = await this.#session.exec(
      "const cb = arguments[arguments.length - 1];" +
        "const a = [...document.querySelectorAll('a')].find((x) => x.textContent.trim() === arguments[0]);" +
        "if (a) { a.click(); cb('ok'); } else cb('missing');",
      [label],
    );
    if (out !== "ok") throw new Error(`link "${label}" ${out}`);
  }

  /** Click the save button inside the section card whose heading matches. */
  async clickSectionSave(heading, saveLabel = "Deel opslaan") {
    await this.waitFor(`save button in "${heading}"`, async () => {
      const out = await this.#session.exec(
        "const cb = arguments[arguments.length - 1];" +
          "const h = [...document.querySelectorAll('h2')].find((x) => x.textContent.trim() === arguments[0]);" +
          "if (h === undefined) { cb('no-section'); return; }" +
          "const card = h.closest('section');" +
          "const btn = [...card.querySelectorAll('button')].find((b) => b.textContent.trim() === arguments[1]);" +
          "if (btn && !btn.disabled) { btn.click(); cb('ok'); } else cb('missing-or-disabled');",
        [heading, saveLabel],
      );
      return out === "ok" ? true : null;
    });
  }

  /** Wait for the "saved" status inside the section card with this heading. */
  async waitForSectionSaved(heading, savedLabel = "Opgeslagen") {
    await this.waitFor(`"${heading}" saved`, async () => {
      const out = await this.#session.exec(
        "const cb = arguments[arguments.length - 1];" +
          "const h = [...document.querySelectorAll('h2')].find((x) => x.textContent.trim() === arguments[0]);" +
          "cb(h !== undefined && h.closest('section').textContent.includes(arguments[1]));",
        [heading, savedLabel],
      );
      return out === true ? true : null;
    });
  }

  /** Fetch JSON from the API in-page (the session cookie rides along). */
  async apiGet(path) {
    const raw = await this.#session.exec(
      "const cb = arguments[arguments.length - 1];" +
        "fetch(arguments[0], { credentials: 'include' })" +
        ".then((r) => r.json()).then((j) => cb(JSON.stringify(j))).catch((e) => cb('ERR:' + e.message));",
      [path],
    );
    if (typeof raw !== "string" || raw.startsWith("ERR:")) {
      throw new Error(`apiGet ${path}: ${raw}`);
    }
    return JSON.parse(raw);
  }

  /** Set a file input to `path` (geckodriver resolves local paths). */
  async uploadFile(css, path) {
    const ref = await this.#session.findElement(css);
    await this.#session.setElementValue(ref, path);
  }

  /** Text of all [role=alert] elements (localized error surfacing). */
  async alerts() {
    return this.#session.exec(
      "const cb = arguments[arguments.length - 1];" +
        "cb([...document.querySelectorAll('[role=alert]')].map((e) => e.textContent.trim()).join(' | '));",
    );
  }

  /**
   * Run axe against the current page (axe-core source injected by the
   * caller). Returns the full axe result; the suite asserts on impacts.
   */
  async runAxe(axeSource) {
    // Synchronous execute: the async variant waits for a callback that the
    // axe source never calls (it only defines window.axe).
    await this.#session.runScript(axeSource);
    const raw = await this.#session.exec(
      "const cb = arguments[arguments.length - 1];" +
        "axe.run().then((r) => cb(JSON.stringify(r))).catch((e) => cb('ERR:' + e.message));",
    );
    if (typeof raw !== "string" || raw.startsWith("ERR:")) {
      throw new Error(`axe run failed: ${raw}`);
    }
    return JSON.parse(raw);
  }
}
