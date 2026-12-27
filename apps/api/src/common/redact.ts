/**
 * Log redaction (audit F8): the privacy posture forbids personal data in
 * logs — recipient addresses, session/magic-link tokens, cookies.
 *
 * Structured fields are redacted by pino's `redact` paths (app.module.ts);
 * this module covers *free text*: exception messages, third-party error
 * strings (nodemailer quotes the recipient in delivery failures) and any
 * message we build ourselves. Keep it conservative — over-redaction costs
 * debuggability, under-redaction leaks.
 */

/** Email addresses in free text. */
const EMAIL_PATTERN = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;

/**
 * Secret-looking URL params (`?token=…`, `&code=…`, …): magic-link URLs and
 * similar carry single-use secrets that must never end up in a log line.
 */
const SECRET_PARAM_PATTERN = /([?&](?:token|code|challengeId|access_token|api_key)=)[^&\s]+/gi;

/** Redact emails and secret URL params from free text. Pure. */
export function redactText(text: string): string {
  return text
    .replace(EMAIL_PATTERN, "[redacted-email]")
    .replace(SECRET_PARAM_PATTERN, "$1[redacted]");
}

/**
 * Error info safe for logs: name, redacted message, redacted stack. Used
 * instead of passing raw error objects to the logger — their messages can
 * quote user input (driver errors, mailer failures).
 */
export function redactError(error: unknown): {
  name: string;
  message: string;
  stack?: string;
} {
  if (error instanceof Error) {
    const entry: { name: string; message: string; stack?: string } = {
      name: error.name,
      message: redactText(error.message),
    };
    if (typeof error.stack === "string" && error.stack.length > 0) {
      entry.stack = redactText(error.stack);
    }
    return entry;
  }
  return { name: "NonError", message: redactText(String(error)) };
}