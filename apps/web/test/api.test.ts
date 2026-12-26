import { afterEach, describe, expect, it, vi } from "vitest";

import { api, ApiError, fetchSession } from "~/lib/api";

afterEach(() => {
  vi.unstubAllGlobals();
});

function stubFetch(status: number, body: string | unknown, contentType = "application/json") {
  const payload = typeof body === "string" ? body : JSON.stringify(body);
  const fetchMock = vi.fn(
    async (_input: string | URL | Request, _init?: RequestInit) =>
      new Response(payload, { status, headers: { "Content-Type": contentType } }),
  );
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

describe("ApiError parsing", () => {
  it("turns the validation envelope into per-field errors", async () => {
    stubFetch(400, {
      code: "validation_failed",
      message: "Validation failed",
      fields: { email: ["Invalid email address"] },
    });
    const error: unknown = await api
      .requestMagicLink({ email: "nope", locale: "nl" })
      .catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(ApiError);
    const apiError = error as ApiError;
    expect(apiError.status).toBe(400);
    expect(apiError.isValidation).toBe(true);
    expect(apiError.fields?.email?.[0]).toBe("Invalid email address");
  });

  it("keeps a generic error for non-JSON bodies (proxy hiccups, 502 HTML…)", async () => {
    stubFetch(502, "<html>bad gateway</html>", "text/html");
    const error: unknown = await api.logout().catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(ApiError);
    const apiError = error as ApiError;
    expect(apiError.status).toBe(502);
    expect(apiError.code).toBe("http_502");
    expect(apiError.fields).toBeNull();
    expect(apiError.isValidation).toBe(false);
  });
});

describe("fetchSession", () => {
  it("returns null on a clean 401 (not signed in)", async () => {
    stubFetch(401, { code: "unauthorized", message: "Not signed in" });
    expect(await fetchSession()).toBeNull();
  });

  it("parses a valid session", async () => {
    stubFetch(200, {
      id: "3f1a2b4c-5d6e-7f80-9102-a3b4c5d6e7f8",
      email: "duo@bowerbird.test",
      locale: "nl",
      role: "member",
      passkeyCount: 0,
    });
    const session = await fetchSession();
    expect(session?.email).toBe("duo@bowerbird.test");
    expect(session?.role).toBe("member");
  });

  it("rejects a malformed session payload", async () => {
    stubFetch(200, { id: "not-a-uuid", email: "duo@bowerbird.test" });
    await expect(fetchSession()).rejects.toThrow();
  });
});

describe("apiFetch conventions", () => {
  it("calls same-origin /api paths with credentials included", async () => {
    const fetchMock = stubFetch(200, { accepted: true });
    await api.requestMagicLink({ email: "duo@bowerbird.test", locale: "nl" });
    expect(fetchMock).toHaveBeenCalledOnce();
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe("/api/auth/magic-link");
    expect(init?.method).toBe("POST");
    expect(init?.credentials).toBe("include");
    expect(init?.headers).toMatchObject({ "Content-Type": "application/json" });
  });
});
