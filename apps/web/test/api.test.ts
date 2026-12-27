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
  it("turns the validation envelope into per-field issues (stable codes, not text)", async () => {
    stubFetch(400, {
      code: "validation_failed",
      message: "Validation failed",
      fields: {
        email: [
          {
            code: "invalid_format",
            message: 'Invalid email: expected string at "email"',
            params: { format: "email", origin: "string" },
          },
        ],
      },
    });
    const error: unknown = await api
      .requestMagicLink({ email: "nope", locale: "nl" })
      .catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(ApiError);
    const apiError = error as ApiError;
    expect(apiError.status).toBe(400);
    expect(apiError.isValidation).toBe(true);
    // Machine-readable issues — the English `message` is logs-only and the
    // web translates code+params (see lib/field-errors).
    expect(apiError.fields?.email?.[0]?.code).toBe("invalid_format");
    expect(apiError.fields?.email?.[0]?.params?.format).toBe("email");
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

/** A profile the contracts' profileSchema accepts (everything empty). */
const PROFILE = {
  userId: "3f1a2b4c-5d6e-7f80-9102-a3b4c5d6e7f8",
  gender: null,
  genderNote: null,
  pronouns: null,
  attraction: [],
  languages: [],
  intent: null,
  relationshipStyle: null,
  birthYear: null,
  city: null,
  bio: null,
  ageRangeMin: null,
  ageRangeMax: null,
  dealbreakers: {},
  questionnaire: {},
  updatedAt: "2026-12-26T00:00:00.000Z",
};

const PHOTO = {
  id: "7c2e9d41-1234-4abc-8def-0123456789ab",
  contentType: "image/jpeg",
  width: 1600,
  height: 896,
  sizeBytes: 4096,
  createdAt: "2026-12-26T00:00:00.000Z",
};

describe("bower API client (M2)", () => {
  it("getProfile parses the profile schema", async () => {
    stubFetch(200, PROFILE);
    const profile = await api.getProfile();
    expect(profile.userId).toBe(PROFILE.userId);
    expect(profile.attraction).toEqual([]);
    expect(profile.dealbreakers).toEqual({});
  });

  it("getProfile rejects a malformed profile (contract enforced client-side too)", async () => {
    stubFetch(200, { ...PROFILE, gender: "catwoman" });
    await expect(api.getProfile()).rejects.toThrow();
  });

  it("updateProfile sends a section-wise PUT and parses the fresh profile", async () => {
    const fetchMock = stubFetch(200, { ...PROFILE, city: "Gent" });
    const profile = await api.updateProfile({ city: "Gent" });
    expect(profile.city).toBe("Gent");
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe("/api/me/profile");
    expect(init?.method).toBe("PUT");
    // Only the section being saved travels — undefined fields are omitted.
    expect(JSON.parse(String(init?.body))).toEqual({ city: "Gent" });
  });

  it("listPhotos parses every row", async () => {
    stubFetch(200, [PHOTO, PHOTO]);
    const photos = await api.listPhotos();
    expect(photos).toHaveLength(2);
    expect(photos[0]?.id).toBe(PHOTO.id);
  });

  it("uploadPhoto sends multipart without a JSON content-type (boundary is the browser's)", async () => {
    const fetchMock = stubFetch(201, PHOTO);
    const photo = await api.uploadPhoto(
      new File([new Uint8Array([1, 2, 3])], "cat.jpg", { type: "image/jpeg" }),
    );
    expect(photo.width).toBe(1600);
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe("/api/me/photos");
    expect(init?.method).toBe("POST");
    expect(init?.credentials).toBe("include");
    expect(init?.body).toBeInstanceOf(FormData);
    // No Content-Type header at all: the browser must set multipart's boundary.
    expect(init?.headers).toBeUndefined();
    expect((init?.body as FormData).get("file")).toBeInstanceOf(File);
  });

  it("uploadPhoto surfaces the upload error envelope", async () => {
    stubFetch(413, { code: "payload_too_large", message: "Photos must be at most 10485760 bytes" });
    const error: unknown = await api
      .uploadPhoto(new File([new Uint8Array(1)], "big.jpg", { type: "image/jpeg" }))
      .catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).code).toBe("payload_too_large");
  });

  it("deletePhoto sends DELETE to the photo's path", async () => {
    const fetchMock = stubFetch(204, "");
    await api.deletePhoto(PHOTO.id);
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe(`/api/me/photos/${PHOTO.id}`);
    expect(init?.method).toBe("DELETE");
  });
});
