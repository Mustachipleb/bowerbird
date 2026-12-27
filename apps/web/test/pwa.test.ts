import { afterEach, describe, expect, it, vi } from "vitest";

import { activateUpdate, startPwa } from "~/lib/pwa";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** Minimal ServiceWorkerRegistration double with capturable listeners. */
function makeRegistration(options: { waiting?: object | null; controller?: object | null } = {}) {
  const listeners = new Map<string, Array<(event?: unknown) => void>>();
  const installing = {
    state: "installing",
    addEventListener: vi.fn((type: string, handler: (event?: unknown) => void) => {
      const list = listeners.get(`installing:${type}`) ?? [];
      list.push(handler);
      listeners.set(`installing:${type}`, list);
    }),
  };
  const registration = {
    waiting: options.waiting ?? null,
    installing,
    addEventListener: vi.fn((type: string, handler: (event?: unknown) => void) => {
      const list = listeners.get(type) ?? [];
      list.push(handler);
      listeners.set(type, list);
    }),
  };
  const emit = (type: string, event?: unknown) => {
    for (const handler of listeners.get(type) ?? []) handler(event);
  };
  const emitInstalling = (type: string, event?: unknown) => {
    for (const handler of listeners.get(`installing:${type}`) ?? []) handler(event);
  };
  return { registration, installing, emit, emitInstalling };
}

/** Install a navigator.serviceWorker mock; returns the register spy. */
function stubServiceWorker(
  registration: object,
  options: { controller?: object | null; getRegistration?: object } = {},
) {
  const controller = options.controller === undefined ? {} : options.controller;
  const serviceWorker = {
    controller,
    register: vi.fn(async () => registration),
    getRegistration: vi.fn(async () => options.getRegistration ?? registration),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  };
  Object.defineProperty(navigator, "serviceWorker", {
    value: serviceWorker,
    configurable: true,
  });
  return serviceWorker;
}

/** Let pending microtasks (promise chains) run. */
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("startPwa (PWA update flow, TODO P4-1)", () => {
  it("is inert outside a production build (dev/test never register)", async () => {
    // vitest runs with PROD=false — even with serviceWorker available the
    // module must not touch it.
    const serviceWorker = stubServiceWorker(makeRegistration().registration);
    const onUpdate = vi.fn();
    startPwa(onUpdate);
    await flush();
    expect(serviceWorker.register).not.toHaveBeenCalled();
    expect(onUpdate).not.toHaveBeenCalled();
  });

  it("prompts when an update is installed behind a running version", async () => {
    vi.stubEnv("PROD", true);
    const { registration, installing, emit, emitInstalling } = makeRegistration();
    // No controller yet: this page load installed the very first worker.
    stubServiceWorker(registration, { controller: null });
    const onUpdate = vi.fn();
    startPwa(onUpdate);
    await flush();
    expect(registration.addEventListener).toHaveBeenCalledWith("updatefound", expect.any(Function));

    emit("updatefound");
    // First install (no controller yet) must not prompt…
    installing.state = "installed";
    emitInstalling("statechange");
    expect(onUpdate).not.toHaveBeenCalled();
    // …but an update behind a running controller must.
    Object.defineProperty(navigator.serviceWorker, "controller", {
      value: {},
      configurable: true,
    });
    emitInstalling("statechange");
    expect(onUpdate).toHaveBeenCalledTimes(1);
  });

  it("prompts immediately when an update is already waiting on load", async () => {
    vi.stubEnv("PROD", true);
    const { registration } = makeRegistration({ waiting: { state: "installed" } });
    stubServiceWorker(registration);
    const onUpdate = vi.fn();
    startPwa(onUpdate);
    await flush();
    expect(onUpdate).toHaveBeenCalledTimes(1);
  });

  it("stops notifying after dispose", async () => {
    vi.stubEnv("PROD", true);
    const { registration, emit, emitInstalling } = makeRegistration();
    stubServiceWorker(registration);
    const onUpdate = vi.fn();
    const dispose = startPwa(onUpdate);
    await flush();
    dispose();
    emit("updatefound");
    emitInstalling("statechange");
    expect(onUpdate).not.toHaveBeenCalled();
  });

  it("survives a failing registration (the app must never break)", async () => {
    vi.stubEnv("PROD", true);
    const serviceWorker = stubServiceWorker({});
    serviceWorker.register.mockRejectedValue(new Error("no sw here"));
    const onUpdate = vi.fn();
    expect(() => startPwa(onUpdate)).not.toThrow();
    await flush();
    expect(onUpdate).not.toHaveBeenCalled();
  });
});

describe("activateUpdate", () => {
  it("posts SKIP_WAITING to the waiting worker and reloads once it controls", async () => {
    vi.stubEnv("PROD", true);
    const postMessage = vi.fn();
    const waiting = { postMessage };
    const registration = { waiting };
    const controllerListeners: Array<() => void> = [];
    const serviceWorker = stubServiceWorker(registration, { getRegistration: registration });
    // Capture the controllerchange listener activateUpdate registers, then
    // fire it (the new worker took control) — no 2 s fallback wait needed.
    serviceWorker.addEventListener.mockImplementation((type: string, handler: () => void) => {
      if (type === "controllerchange") controllerListeners.push(handler);
    });
    const reload = vi.fn();
    Object.defineProperty(window, "location", { value: { reload }, configurable: true });

    // Start activation, let it reach the "wait for control" step, then fire
    // controllerchange (the new worker took control) — no 2 s fallback wait.
    const activation = activateUpdate();
    await flush();
    expect(postMessage).toHaveBeenCalledWith({ type: "SKIP_WAITING" });
    for (const handler of controllerListeners) handler();
    await activation;
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("does nothing when no worker is waiting", async () => {
    vi.stubEnv("PROD", true);
    stubServiceWorker({ waiting: null });
    const reload = vi.fn();
    Object.defineProperty(window, "location", { value: { reload }, configurable: true });
    await activateUpdate();
    expect(reload).not.toHaveBeenCalled();
  });
});
