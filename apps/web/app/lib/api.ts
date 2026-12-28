import {
  appealListSchema,
  appealSchema,
  conversationListSchema,
  conversationSchema,
  dailySetSchema,
  errorResponseSchema,
  exitFeedbackRequestSchema,
  exportSchema,
  interestAcceptedSchema,
  introductionHistorySchema,
  inviteBalanceSchema,
  intakeAcceptedSchema,
  matchListSchema,
  messageListSchema,
  messageSchema,
  moderationNoticeListSchema,
  moderationReportListSchema,
  moderationReportSchema,
  notificationPreferencesSchema,
  passkeyListSchema,
  photoSchema,
  profileSchema,
  pushSubscriptionRequestSchema,
  reportListSchema,
  reportSchema,
  restingRequestSchema,
  restingStateSchema,
  sessionResponseSchema,
  transparencyMetricsSchema,
  updateNotificationPreferencesRequestSchema,
  validationErrorSchema,
  vapidPublicKeySchema,
  type AcceptedResponse,
  type Appeal,
  type AppealList,
  type Conversation,
  type ConversationList,
  type ConversationStatusFilter,
  type DailySet,
  type ExitFeedbackReason,
  type ExportData,
  type FieldIssue,
  type IntakeRequest,
  type InterestAccepted,
  type IntroductionHistory,
  type InviteBalance,
  type InviteCreateResponse,
  type InviteRedeemRequest,
  type MagicLinkRequest,
  type MatchList,
  type Message,
  type MessageList,
  type ModerationAction,
  type ModerationNoticeList,
  type ModerationReport,
  type ModerationReportList,
  type NotificationPreferences,
  type PasskeyList,
  type Photo,
  type Profile,
  type ProfileUpdate,
  type PushSubscriptionRequest,
  type Report,
  type ReportCategory,
  type ReportList,
  type ReportStatus,
  type RestingRequest,
  type RestingState,
  type SessionResponse,
  type TransparencyMetrics,
  type UpdateNotificationPreferencesRequest,
} from "@bowerbird/contracts";

/**
 * Thin typed client for the Bowerbird API.
 *
 * Conventions (architecture §4/§5):
 * - relative `/api` paths — same origin through Caddy in production and the
 *   Vite dev proxy in development, so the session cookie is always same-site;
 * - `credentials: "include"` for the httpOnly session cookie;
 * - every non-2xx carries the shared {code, message[, fields]} envelope —
 *   parsed here into an {@link ApiError} so forms can highlight fields
 *   without re-implementing validation.
 */

/**
 * Field-level validation details: dotted field path → issues. Each issue
 * carries a stable machine code (+ primitive params) that the web translates
 * (see `lib/field-errors`); the English `message` is logs-only and is never
 * rendered (audit F3).
 */
export type ApiFieldErrors = Record<string, FieldIssue[]>;

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly fields: ApiFieldErrors | null;

  constructor(status: number, code: string, message: string, fields: ApiFieldErrors | null) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.fields = fields;
  }

  get isValidation(): boolean {
    return this.code === "validation_failed";
  }
}

/** SimpleWebAuthn's registration-options JSON (web does not depend on the server package). */
export interface RegistrationOptionsJSON {
  challenge: string;
  rp: { id: string; name: string };
  user: { id: string; name: string; displayName: string };
  pubKeyCredParams: { type: "public-key"; alg: number }[];
  timeout?: number;
  excludeCredentials?: { id: string; type: "public-key"; transports?: string[] }[];
  authenticatorSelection?: Record<string, unknown>;
  attestation?: string;
  [key: string]: unknown;
}

/** SimpleWebAuthn's authentication-options JSON (web does not depend on the server package). */
export interface AuthenticationOptionsJSON {
  challenge: string;
  rpId?: string;
  allowCredentials?: { id: string; type: "public-key"; transports?: AuthenticatorTransport[] }[];
  timeout?: number;
  userVerification?: "required" | "preferred" | "discouraged";
}

async function parseError(res: Response): Promise<ApiError> {
  let code = `http_${res.status}`;
  let message = "The request failed";
  let fields: ApiFieldErrors | null = null;
  try {
    const body: unknown = await res.json();
    const base = errorResponseSchema.safeParse(body);
    if (base.success) {
      code = base.data.code;
      message = base.data.message;
    }
    const validation = validationErrorSchema.safeParse(body);
    if (validation.success) fields = validation.data.fields;
  } catch {
    // Non-JSON error body (proxy hiccup, 502 HTML…) — keep the generic values.
  }
  return new ApiError(res.status, code, message, fields);
}

async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`/api${path}`, {
    credentials: "include",
    ...init,
    headers: { "Content-Type": "application/json", ...init.headers },
  });
  if (!res.ok) throw await parseError(res);
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

/** The signed-in user, or null when the session cookie is missing/expired. */
export async function fetchSession(): Promise<SessionResponse | null> {
  const res = await fetch("/api/auth/session", { credentials: "include" });
  if (res.status === 401) return null;
  if (!res.ok) throw await parseError(res);
  return sessionResponseSchema.parse(await res.json());
}

export const api = {
  // --- auth -------------------------------------------------------------------
  requestMagicLink(body: MagicLinkRequest): Promise<AcceptedResponse> {
    return apiFetch("/auth/magic-link", { method: "POST", body: JSON.stringify(body) });
  },

  logout(): Promise<void> {
    return apiFetch("/auth/logout", { method: "POST" });
  },

  // --- invites (spec §3.1) ------------------------------------------------------
  redeemInvite(body: InviteRedeemRequest): Promise<AcceptedResponse> {
    return apiFetch("/invites/redeem", { method: "POST", body: JSON.stringify(body) });
  },

  getInviteBalance(): Promise<InviteBalance> {
    return apiFetch("/invites/balance").then((body) => inviteBalanceSchema.parse(body));
  },

  createInvite(): Promise<InviteCreateResponse> {
    return apiFetch("/invites", { method: "POST" });
  },

  // --- curated intake (no queue position exists — spec §3.1) ---------------------
  submitIntake(body: IntakeRequest): Promise<AcceptedResponse> {
    return apiFetch<AcceptedResponse>("/intake", {
      method: "POST",
      body: JSON.stringify(body),
      // Validate the response too: the accepted shape structurally cannot
      // carry a waitlist position.
    }).then((body) => {
      intakeAcceptedSchema.parse(body);
      return body;
    });
  },

  // --- passkeys (optional add-on) ------------------------------------------------
  passkeyRegisterOptions(): Promise<{ challengeId: string; options: RegistrationOptionsJSON }> {
    return apiFetch("/auth/passkeys/register/options", { method: "POST" });
  },

  passkeyRegisterVerify(challengeId: string, credential: unknown): Promise<void> {
    return apiFetch("/auth/passkeys/register/verify", {
      method: "POST",
      body: JSON.stringify({ challengeId, credential }),
    });
  },

  listPasskeys(): Promise<PasskeyList> {
    return apiFetch("/auth/passkeys").then((body) => passkeyListSchema.parse(body));
  },

  passkeyLoginOptions(email: string): Promise<{
    challengeId: string;
    options: AuthenticationOptionsJSON;
  }> {
    return apiFetch("/auth/passkeys/login/options", {
      method: "POST",
      body: JSON.stringify({ email }),
    });
  },

  /** Passkey login, step 2: verify → session cookie → the session user. */
  passkeyLoginVerify(
    email: string,
    challengeId: string,
    credential: unknown,
  ): Promise<SessionResponse> {
    return apiFetch("/auth/passkeys/login/verify", {
      method: "POST",
      body: JSON.stringify({ email, challengeId, credential }),
    }).then((body) => sessionResponseSchema.parse(body));
  },

  passkeyDelete(id: string): Promise<void> {
    return apiFetch(`/auth/passkeys/${encodeURIComponent(id)}`, { method: "DELETE" });
  },

  // --- the bower (M2, spec §4.1/§4.2) ------------------------------------------
  getProfile(): Promise<Profile> {
    return apiFetch("/me/profile").then((body) => profileSchema.parse(body));
  },

  /**
   * Section-wise update: only the fields present in `patch` are written
   * (undefined = untouched, null = clears). Callers send one section at a
   * time — the bower is built up over weeks, never all at once.
   */
  updateProfile(patch: ProfileUpdate): Promise<Profile> {
    return apiFetch("/me/profile", { method: "PUT", body: JSON.stringify(patch) }).then((body) =>
      profileSchema.parse(body),
    );
  },

  // --- photos (M2) --------------------------------------------------------------
  listPhotos(): Promise<Photo[]> {
    return apiFetch("/me/photos").then((body) =>
      (body as unknown[]).map((item) => photoSchema.parse(item)),
    );
  },

  /**
   * Upload one photo. Deliberately not apiFetch: multipart needs the browser
   * to set its own Content-Type (with the boundary) — the server re-encodes
   * the bytes (EXIF/GPS stripped) before storing them.
   */
  async uploadPhoto(file: File): Promise<Photo> {
    const form = new FormData();
    form.append("file", file);
    const res = await fetch("/api/me/photos", {
      method: "POST",
      credentials: "include",
      body: form,
    });
    if (!res.ok) throw await parseError(res);
    return photoSchema.parse(await res.json());
  },

  deletePhoto(id: string): Promise<void> {
    return apiFetch(`/me/photos/${encodeURIComponent(id)}`, { method: "DELETE" });
  },

  // --- matching (M3, spec §4.2/§4.3) ------------------------------------------
  /**
   * Today's daily set: 3–5 candidate views + why bullets, the day's single
   * "yes" state, any pending interest and the most recent round's closure.
   * Candidate photos are fetched through `/api/photos/:id` (the same-origin
   * authenticated route the <img> tags use directly — no client method
   * needed, the session cookie travels with the request).
   */
  getTodayIntroductions(): Promise<DailySet> {
    return apiFetch("/me/introductions/today").then((body) => dailySetSchema.parse(body));
  },

  /** Resolved round history — neutral closures, never who declined. */
  getIntroductionHistory(): Promise<IntroductionHistory> {
    return apiFetch("/me/introductions/history").then((body) =>
      introductionHistorySchema.parse(body),
    );
  },

  /**
   * The day's single "yes" (bilateral opt-in — there is no "pass"). The
   * response is identical whether or not the recipient reciprocated, so
   * callers simply refetch today's set afterwards.
   */
  expressInterest(toUserId: string): Promise<InterestAccepted> {
    return apiFetch("/me/interests", {
      method: "POST",
      body: JSON.stringify({ toUserId }),
    }).then((body) => interestAcceptedSchema.parse(body));
  },

  /** Formed matches (both said yes) — conversations build on these in M4. */
  listMatches(): Promise<MatchList> {
    return apiFetch("/me/matches").then((body) => matchListSchema.parse(body));
  },

  // --- resting mode (IDEAS.MD idea 6, approved 2026-12-28) --------------------
  /** The member's own resting state — the account card and today's calm line. */
  getResting(): Promise<RestingState> {
    return apiFetch("/me/resting").then((body) => restingStateSchema.parse(body));
  },

  /** Start resting for a fixed period, or resume (clears the marker). */
  setResting(request: RestingRequest): Promise<RestingState> {
    return apiFetch("/me/resting", {
      method: "PUT",
      body: JSON.stringify(restingRequestSchema.parse(request)),
    }).then((body) => restingStateSchema.parse(body));
  },

  // --- conversations (M4, spec §4.5) -------------------------------------------
  /**
   * The member's conversations (newest activity first; `status` filters to
   * one lifecycle state). No read/online/typing state exists to fetch —
   * the contracts cannot carry it.
   */
  listConversations(status?: ConversationStatusFilter): Promise<ConversationList> {
    const query = status === undefined ? "" : `?status=${encodeURIComponent(status)}`;
    return apiFetch(`/me/conversations${query}`).then((body) => conversationListSchema.parse(body));
  },

  getConversation(id: string): Promise<Conversation> {
    return apiFetch(`/me/conversations/${encodeURIComponent(id)}`).then((body) =>
      conversationSchema.parse(body),
    );
  },

  /** The full thread, oldest first. */
  getMessages(conversationId: string): Promise<MessageList> {
    return apiFetch(`/me/conversations/${encodeURIComponent(conversationId)}/messages`).then(
      (body) => messageListSchema.parse(body),
    );
  },

  /**
   * Post a message (trimmed, 1–2000 chars). Closed/archived conversations
   * refuse with a neutral 409. The recipient is notified only if they
   * opted in (default off) — the client never sends or reads any receipt.
   */
  sendMessage(conversationId: string, body: string): Promise<Message> {
    return apiFetch(`/me/conversations/${encodeURIComponent(conversationId)}/messages`, {
      method: "POST",
      body: JSON.stringify({ body }),
    }).then((response) => messageSchema.parse(response));
  },

  /** Graceful close — one tap, no body, neutral for both sides. */
  closeConversation(conversationId: string): Promise<Conversation> {
    return apiFetch(`/me/conversations/${encodeURIComponent(conversationId)}/close`, {
      method: "POST",
    }).then((body) => conversationSchema.parse(body));
  },

  /** Restore an archived conversation. */
  restoreConversation(conversationId: string): Promise<Conversation> {
    return apiFetch(`/me/conversations/${encodeURIComponent(conversationId)}/restore`, {
      method: "POST",
    }).then((body) => conversationSchema.parse(body));
  },

  // --- trust (M5, spec §3) ----------------------------------------------------
  /**
   * Block a member — bilateral-hiding: the two of you never appear in each
   * other's introductions or messages, and any existing conversation ends
   * neutrally. The response is empty: there is nothing to confirm on the
   * wire, and the block is never revealed to the blocked member.
   */
  blockMember(userId: string): Promise<void> {
    return apiFetch("/me/blocks", {
      method: "POST",
      body: JSON.stringify({ userId }),
    });
  },

  /** Unblock a member (idempotent — unblocking a stranger is a no-op). */
  unblockMember(userId: string): Promise<void> {
    return apiFetch(`/me/blocks/${encodeURIComponent(userId)}`, { method: "DELETE" });
  },

  /**
   * File a report against a member (notice-and-action, DSA Art. 16). The
   * report is internal — the reported member never sees it. The response
   * is the report's own view (status `pending`).
   */
  reportMember(targetUserId: string, category: ReportCategory, details?: string): Promise<Report> {
    return apiFetch("/me/reports", {
      method: "POST",
      body: JSON.stringify({ targetType: "user", targetUserId, category, details }),
    }).then((body) => reportSchema.parse(body));
  },

  /** The member's OWN reports, newest first — never anyone else's, no counts. */
  listMyReports(): Promise<ReportList> {
    return apiFetch("/me/reports").then((body) => reportListSchema.parse(body));
  },

  /** Appeal a resolution on the member's OWN report (one appeal per report). */
  appealReport(reportId: string, details: string): Promise<Appeal> {
    return apiFetch(`/me/reports/${encodeURIComponent(reportId)}/appeal`, {
      method: "POST",
      body: JSON.stringify({ details }),
    }).then((body) => appealSchema.parse(body));
  },

  /** File a complaint about the service itself (DSA Art. 20, no report). */
  fileComplaint(details: string): Promise<Appeal> {
    return apiFetch("/me/appeals", {
      method: "POST",
      body: JSON.stringify({ details }),
    }).then((body) => appealSchema.parse(body));
  },

  /** The member's OWN appeals/complaints, newest first. */
  listMyAppeals(): Promise<AppealList> {
    return apiFetch("/me/appeals").then((body) => appealListSchema.parse(body));
  },

  /**
   * The member's notices: reports against them with a member-affecting
   * resolution — the resolution + statement of reason (DSA Art. 17). No
   * reporter identity: the wire shape cannot carry one.
   */
  listModerationNotices(): Promise<ModerationNoticeList> {
    return apiFetch("/me/moderation-notices").then((body) =>
      moderationNoticeListSchema.parse(body),
    );
  },

  // --- moderation (admin only — the guard is the API's, the UI hides the nav) ---
  /** The report queue (internal: carries both member ids). */
  listReportQueue(status?: ReportStatus): Promise<ModerationReportList> {
    const query = status === undefined ? "" : `?status=${encodeURIComponent(status)}`;
    return apiFetch(`/admin/reports${query}`).then((body) =>
      moderationReportListSchema.parse(body),
    );
  },

  /** Act on a report (dismiss/warning/suspension/ban/pause|resume invites). */
  actOnReport(
    reportId: string,
    action: ModerationAction,
    statementOfReason?: string,
  ): Promise<ModerationReport> {
    return apiFetch(`/admin/reports/${encodeURIComponent(reportId)}/action`, {
      method: "POST",
      body: JSON.stringify({ action, statementOfReason }),
    }).then((body) => moderationReportSchema.parse(body));
  },

  /** The appeal/complaint queue (internal). */
  listAppealQueue(): Promise<AppealList> {
    return apiFetch("/admin/appeals").then((body) => appealListSchema.parse(body));
  },

  /** Resolve an appeal/complaint: upheld/rejected + statement of reason. */
  resolveAppeal(
    appealId: string,
    status: "upheld" | "rejected",
    statementOfReason: string,
  ): Promise<Appeal> {
    return apiFetch(`/admin/appeals/${encodeURIComponent(appealId)}/action`, {
      method: "POST",
      body: JSON.stringify({ status, statementOfReason }),
    }).then((body) => appealSchema.parse(body));
  },

  // --- transparency (public — aggregate only, DSA Art. 15 / spec §5) ------------
  getTransparency(): Promise<TransparencyMetrics> {
    return apiFetch("/transparency").then((body) => transparencyMetricsSchema.parse(body));
  },

  // --- data rights (GDPR Art. 15/17 — TODO P3-4) ---------------------------------
  /** Everything the product holds about the member, as contract-shaped JSON. */
  getExport(): Promise<ExportData> {
    return apiFetch("/me/export").then((body) => exportSchema.parse(body));
  },

  /** Erase the account (irreversible). 204 — the session is dead after. */
  deleteAccount(): Promise<void> {
    return apiFetch("/me", { method: "DELETE" });
  },

  /**
   * The optional anonymous "why are you leaving?" of the erasure moment
   * (product decision 2026-12-28). Sent before the erase so the session is
   * still alive; stored without any member link. An empty selection is
   * skipped by the caller — and a failure here never blocks erasure.
   */
  submitExitFeedback(reasons: ExitFeedbackReason[]): Promise<void> {
    return apiFetch("/exit-feedback", {
      method: "POST",
      body: JSON.stringify(exitFeedbackRequestSchema.parse({ reasons })),
    }).then(() => undefined);
  },

  // --- notification preferences (opt-in, default off) ----------------------------
  getNotificationPreferences(): Promise<NotificationPreferences> {
    return apiFetch("/me/notification-preferences").then((body) =>
      notificationPreferencesSchema.parse(body),
    );
  },

  updateNotificationPreferences(
    patch: UpdateNotificationPreferencesRequest,
  ): Promise<NotificationPreferences> {
    return apiFetch("/me/notification-preferences", {
      method: "PUT",
      body: JSON.stringify(updateNotificationPreferencesRequestSchema.parse(patch)),
    }).then((body) => notificationPreferencesSchema.parse(body));
  },

  // --- web push (M6, TODO P4-2 — opt-in, neutral payloads) -------------------
  /**
   * The VAPID public key (public information by design). `publicKey: null`
   * means the operator has not configured VAPID — the client then offers no
   * push toggle at all (fail-safe, no external service).
   */
  getPushPublicKey(): Promise<{ publicKey: string | null }> {
    return apiFetch("/push/public-key").then((body) => vapidPublicKeySchema.parse(body));
  },

  /** Store one browser subscription for this member (keys are secret-ish). */
  subscribePush(subscription: PushSubscriptionRequest): Promise<AcceptedResponse> {
    return apiFetch("/me/push-subscriptions", {
      method: "POST",
      body: JSON.stringify(pushSubscriptionRequestSchema.parse(subscription)),
    }).then((body) => body as AcceptedResponse);
  },

  /** Drop one browser subscription (idempotent). */
  unsubscribePush(endpoint: string): Promise<void> {
    return apiFetch("/me/push-subscriptions", {
      method: "DELETE",
      body: JSON.stringify({ endpoint }),
    });
  },
} as const;
