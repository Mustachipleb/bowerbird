import {
  sendNotification,
  setVapidDetails,
  type PushSubscription,
  type RequestOptions,
  type SendResult,
} from "web-push";

/**
 * The web-push surface PushService actually needs (M6, TODO P4-2).
 *
 * Two reasons this is an interface and not a direct `web-push` import:
 * - web-push v4 is a pure-ESM package with NAMED exports only (no default
 *   export) — the injectable keeps the dependency behind a seam the test
 *   suites can replace (no network, ever, in tests);
 * - the API's privacy rules about delivery (TTL, payload shape, failure
 *   handling) are pinned in PushService, which stays testable without
 *   touching the library.
 *
 * The default implementation delegates to web-push 1:1.
 */
export interface PushTransport {
  setVapidDetails(subject: string, publicKey: string, privateKey: string): void;
  sendNotification(
    subscription: PushSubscription,
    payload: string,
    options: RequestOptions,
  ): Promise<SendResult>;
}

/** DI token for the transport (PushModule binds the real one). */
export const PUSH_TRANSPORT = "PUSH_TRANSPORT";

/** The production transport — the only place that imports web-push. */
export const defaultPushTransport: PushTransport = {
  setVapidDetails: (subject, publicKey, privateKey) => {
    setVapidDetails(subject, publicKey, privateKey);
  },
  sendNotification: (subscription, payload, options) =>
    sendNotification(subscription, payload, options),
};
