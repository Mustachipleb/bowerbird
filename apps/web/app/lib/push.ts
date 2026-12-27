import { api } from "./api";

/**
 * Web push client (M6, TODO P4-2).
 *
 * Posture mirrors the whole product:
 * - **Opt-in, per device**: nothing happens until the member flips the
 *   toggle in their notification settings AND grants the browser
 *   permission. The server re-checks the per-event preferences before any
 *   send (defense in depth) — this client only registers the subscription.
 * - **No silent pushes**: `userVisibleOnly: true` — every push shows a
 *   notification; the protocol cannot be used for background tracking.
 * - **Neutral payloads**: the service worker renders exactly what the API
 *   sends ({title, body, url} — no content, no names); nothing here reads
 *   or stores message data.
 * - **Fail-safe**: an unsupported browser, a denied permission or an
 *   unconfigured server (no VAPID key) simply means no toggle — the app
 *   never degrades and never nags.
 *
 * iOS note: Safari only delivers web push to **installed** PWAs (iOS
 * 16.4+); in a plain browser tab `pushSupported()` is true but
 * `pushManager.subscribe` will fail — the UI surfaces a quiet error.
 */

/** Browser support check — false in happy-dom/jsdom and old browsers. */
export function pushSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof navigator !== "undefined" &&
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window
  );
}

/** The base64url VAPID public key → the Uint8Array PushManager wants. */
export function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replaceAll("-", "+").replaceAll("_", "/");
  const rawData = atob(base64);
  return Uint8Array.from([...rawData].map((char) => char.charCodeAt(0)));
}

export type EnablePushResult =
  { ok: true } | { ok: false; reason: "unsupported" | "denied" | "unavailable" | "failed" };

/**
 * Turn push on for this device: permission → subscribe → store the
 * subscription server-side. Returns a reason code the UI translates; it
 * never throws.
 */
export async function enablePush(): Promise<EnablePushResult> {
  if (!pushSupported()) return { ok: false, reason: "unsupported" };
  let permission: NotificationPermission;
  try {
    permission = await Notification.requestPermission();
  } catch {
    return { ok: false, reason: "failed" };
  }
  if (permission !== "granted") return { ok: false, reason: "denied" };

  let publicKey: string | null;
  try {
    publicKey = (await api.getPushPublicKey()).publicKey;
  } catch {
    return { ok: false, reason: "unavailable" };
  }
  // Fail-safe: the operator has not configured VAPID — no key, no push.
  if (publicKey === null) return { ok: false, reason: "unavailable" };

  try {
    const registration = await navigator.serviceWorker.ready;
    const subscription = await registration.pushManager.subscribe({
      // Every push must be visible to the member — no silent pushes, ever.
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(publicKey),
    });
    const json = subscription.toJSON();
    if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) {
      return { ok: false, reason: "failed" };
    }
    await api.subscribePush({
      endpoint: json.endpoint,
      keys: { p256dh: json.keys.p256dh, auth: json.keys.auth },
    });
    return { ok: true };
  } catch {
    return { ok: false, reason: "failed" };
  }
}

/**
 * Turn push off for this device: unsubscribe locally, then drop the stored
 * subscription (best-effort — a missed server delete self-heals: pushes to
 * the dead endpoint answer 404/410 and the API removes the row).
 */
export async function disablePush(): Promise<boolean> {
  if (!pushSupported()) return false;
  try {
    const registration = await navigator.serviceWorker.getRegistration();
    const subscription = await registration?.pushManager.getSubscription();
    if (subscription === undefined || subscription === null) return true;
    const endpoint = subscription.endpoint;
    await subscription.unsubscribe();
    await api.unsubscribePush(endpoint);
    return true;
  } catch {
    return false;
  }
}

/** Whether this device currently has a push subscription (for the toggle). */
export async function hasPushSubscription(): Promise<boolean> {
  if (!pushSupported()) return false;
  try {
    const registration = await navigator.serviceWorker.getRegistration();
    const subscription = await registration?.pushManager.getSubscription();
    return subscription !== undefined && subscription !== null;
  } catch {
    return false;
  }
}
