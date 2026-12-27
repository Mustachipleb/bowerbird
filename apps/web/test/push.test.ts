import { afterEach, describe, expect, it, vi } from "vitest";

import {
  disablePush,
  enablePush,
  hasPushSubscription,
  pushSupported,
  urlBase64ToUint8Array,
} from "~/lib/push";

/**
 * Web push client tests (M6, TODO P4-2). happy-dom has no service
 * worker/PushManager — exactly the "unsupported browser" case the product
 * must handle quietly. The supported-browser paths are exercised with a
 * minimal navigator.serviceWorker/PushManager/Notification stub.
 */

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  // Undo the environment stubs (defineProperty on window/navigator).
  for (const target of [window, navigator] as unknown as Array<Record<string, unknown>>) {
    for (const key of ["PushManager", "Notification", "serviceWorker"]) {
      if (Object.prototype.hasOwnProperty.call(target, key)) {
        delete target[key];
      }
    }
  }
});

/** The fixed test VAPID public key (same fixture as the API test env). */
const TEST_PUBLIC_KEY =
  "BJ48oYXO6HCVYKaGZCarZhGMnSOcytw7D1OIlGKaXjcXbAPu7_s-Tc0p5psCpVopw3TcB9n566VI5Vo6KiwNFNc";

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

/** A browser-shaped PushSubscription double. */
function makeSubscription(endpoint = "https://push.example.org/send/device-1") {
  return {
    endpoint,
    unsubscribe: vi.fn(async () => true),
    toJSON: () => ({
      endpoint,
      keys: { p256dh: "test-p256dh", auth: "test-auth" },
    }),
  };
}

/** Install the supported-browser environment stubs. */
function stubPushEnvironment(
  options: {
    permission?: NotificationPermission;
    subscription?: ReturnType<typeof makeSubscription> | null;
  } = {},
) {
  const subscribe = vi.fn(async () => options.subscription ?? makeSubscription());
  const registration = {
    pushManager: {
      subscribe,
      getSubscription: vi.fn(async () => options.subscription ?? null),
    },
  };
  Object.defineProperty(window, "PushManager", {
    value: class PushManager {},
    configurable: true,
  });
  Object.defineProperty(window, "Notification", {
    value: Object.assign(class Notification {}, {
      requestPermission: vi.fn(async () => options.permission ?? "granted"),
    }),
    configurable: true,
  });
  Object.defineProperty(navigator, "serviceWorker", {
    value: {
      ready: Promise.resolve(registration),
      getRegistration: vi.fn(async () => registration),
    },
    configurable: true,
  });
  return { subscribe, registration };
}

describe("pushSupported", () => {
  it("is false in a browser without service workers/push (happy-dom)", () => {
    expect(pushSupported()).toBe(false);
  });

  it("is true once the environment stubs are in place", () => {
    stubPushEnvironment();
    expect(pushSupported()).toBe(true);
  });
});

describe("urlBase64ToUint8Array", () => {
  it("decodes the base64url VAPID key into the uncompressed P-256 point", () => {
    const bytes = urlBase64ToUint8Array(TEST_PUBLIC_KEY);
    // P-256 uncompressed point: 0x04 || X (32) || Y (32) = 65 bytes.
    expect(bytes).toHaveLength(65);
    expect(bytes[0]).toBe(4);
  });

  it("handles keys with and without padding", () => {
    const withPadding = urlBase64ToUint8Array("SGk="); // "Hi"
    expect([...withPadding]).toEqual([72, 105]);
    const withoutPadding = urlBase64ToUint8Array("SGk");
    expect([...withoutPadding]).toEqual([72, 105]);
  });
});

describe("enablePush", () => {
  it("refuses quietly in an unsupported browser (no toggle, no errors)", async () => {
    const result = await enablePush();
    expect(result).toEqual({ ok: false, reason: "unsupported" });
  });

  it("stops at a denied browser permission (never subscribes, never stores)", async () => {
    const { subscribe } = stubPushEnvironment({ permission: "denied" });
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const result = await enablePush();
    expect(result).toEqual({ ok: false, reason: "denied" });
    expect(subscribe).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("stops when the server has no VAPID key configured (fail-safe)", async () => {
    const { subscribe } = stubPushEnvironment();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse(200, { publicKey: null })),
    );

    const result = await enablePush();
    expect(result).toEqual({ ok: false, reason: "unavailable" });
    expect(subscribe).not.toHaveBeenCalled();
  });

  it("walks the full flow: permission → subscribe (visible-only) → store", async () => {
    const subscription = makeSubscription();
    const { subscribe } = stubPushEnvironment({ subscription });
    const posted: unknown[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
        const url = String(input);
        if (url === "/api/push/public-key") {
          return jsonResponse(200, { publicKey: TEST_PUBLIC_KEY });
        }
        if (url === "/api/me/push-subscriptions" && init?.method === "POST") {
          posted.push(JSON.parse(String(init.body)));
          return jsonResponse(201, { accepted: true });
        }
        return jsonResponse(404, { code: "not_found" });
      }),
    );

    const result = await enablePush();
    expect(result).toEqual({ ok: true });
    // Every push must be visible to the member — no silent pushes, ever.
    expect(subscribe).toHaveBeenCalledWith({
      userVisibleOnly: true,
      applicationServerKey: expect.any(Uint8Array),
    });
    expect(posted).toEqual([
      {
        endpoint: subscription.endpoint,
        keys: { p256dh: "test-p256dh", auth: "test-auth" },
      },
    ]);
  });

  it("reports a failed subscribe (e.g. iOS without an installed PWA)", async () => {
    stubPushEnvironment();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse(200, { publicKey: TEST_PUBLIC_KEY })),
    );
    // Break the subscribe step (iOS Safari in a non-installed tab does this).
    Object.defineProperty(navigator, "serviceWorker", {
      value: {
        ready: Promise.resolve({
          pushManager: {
            subscribe: vi.fn(async () => {
              throw new Error("push service unavailable");
            }),
            getSubscription: vi.fn(async () => null),
          },
        }),
        getRegistration: vi.fn(async () => null),
      },
      configurable: true,
    });

    const result = await enablePush();
    expect(result).toEqual({ ok: false, reason: "failed" });
  });
});

describe("disablePush", () => {
  it("refuses quietly in an unsupported browser", async () => {
    await expect(disablePush()).resolves.toBe(false);
  });

  it("unsubscribes locally and drops the stored subscription", async () => {
    const subscription = makeSubscription();
    stubPushEnvironment({ subscription });
    const deleted: unknown[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
        const url = String(input);
        if (url === "/api/me/push-subscriptions" && init?.method === "DELETE") {
          deleted.push(JSON.parse(String(init.body)));
          return new Response(null, { status: 204 });
        }
        return jsonResponse(404, { code: "not_found" });
      }),
    );

    await expect(disablePush()).resolves.toBe(true);
    expect(subscription.unsubscribe).toHaveBeenCalled();
    expect(deleted).toEqual([{ endpoint: subscription.endpoint }]);
  });

  it("is a no-op when the device has no subscription", async () => {
    stubPushEnvironment({ subscription: null });
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    await expect(disablePush()).resolves.toBe(true);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("hasPushSubscription", () => {
  it("is false without support and reports the device subscription", async () => {
    expect(await hasPushSubscription()).toBe(false);
    const subscription = makeSubscription();
    stubPushEnvironment({ subscription });
    expect(await hasPushSubscription()).toBe(true);
  });
});
