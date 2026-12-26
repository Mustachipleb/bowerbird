import type { FieldIssue } from "@bowerbird/contracts";

import i18n from "~/i18n/config";
import { ApiError } from "~/lib/api";

/**
 * Server validation errors → localized messages (audit F3).
 *
 * The API's validation envelope carries stable machine codes plus primitive
 * params (`{ code, message, params }` per field — packages/contracts'
 * `fieldIssueSchema`). The English `message` is a logs-only fallback: the UI
 * must never render it, because a Dutch or French visitor would otherwise see
 * raw Zod/English text. This module maps code+params onto catalogue keys and
 * interpolates the params into them; anything unrecognised degrades to the
 * localized generic `errors.invalid`.
 */

/** The slice of i18next's `t` this module needs. */
export type TranslateFn = (
  key: string,
  options?: Record<string, string | number | boolean | undefined>,
) => string;

const translate: TranslateFn = (key, options) =>
  options === undefined ? i18n.t(key) : i18n.t(key, options);

/** True when the catalogue actually defines `errors.rules.<rule>`. */
function knownRule(rule: string): boolean {
  // Guard against prototype-chain names; rule values are set by our own
  // contracts schemas, never by user input.
  if (!/^[a-z][a-zA-Z0-9]*$/.test(rule)) return false;
  const key = `errors.rules.${rule}`;
  return i18n.exists(key) && translate(key) !== key;
}

/** One server field issue → localized message. Pure: takes `t` for tests. */
export function fieldIssueMessage(issue: FieldIssue, t: TranslateFn): string {
  const params = issue.params ?? {};
  switch (issue.code) {
    case "too_small":
      if (params.origin === "string") return t("errors.tooShort", { min: params.minimum });
      if (params.origin === "number" || params.origin === "int") {
        return t("errors.tooLow", { min: params.minimum });
      }
      return t("errors.invalid");
    case "too_big":
      if (params.origin === "string") return t("errors.tooLong", { max: params.maximum });
      if (params.origin === "number" || params.origin === "int") {
        return t("errors.tooHigh", { max: params.maximum });
      }
      if (params.origin === "array") return t("errors.tooMany", { max: params.maximum });
      return t("errors.invalid");
    case "invalid_format":
      if (params.format === "email") return t("errors.invalidEmail");
      return t("errors.invalid");
    case "invalid_type":
      if (params.expected === "int" || params.expected === "number") {
        return t("errors.invalidNumber");
      }
      return t("errors.invalid");
    case "invalid_value":
      return t("errors.invalidValue");
    case "custom": {
      const rule = params.rule;
      if (typeof rule === "string" && knownRule(rule)) {
        return t(`errors.rules.${rule}`);
      }
      return t("errors.invalid");
    }
    default:
      // Unknown code (new Zod version, new server check): stay localized.
      return t("errors.invalid");
  }
}

/** First issue for `field` (e.g. "email" or "dealbreakers.smoking.habit"). */
export function firstFieldIssueMessage(
  fields: Record<string, FieldIssue[]> | null | undefined,
  field: string,
  t: TranslateFn,
): string | undefined {
  const issues = fields?.[field];
  const first = issues?.[0];
  if (first === undefined) return undefined;
  return fieldIssueMessage(first, t);
}

/**
 * The localized error for one field of a failed mutation/request, or
 * `undefined` when there is none (non-validation error, other field, …).
 * Uses the initialized i18next instance — call during render so a language
 * switch re-renders.
 */
export function validationFieldError(error: unknown, field: string): string | undefined {
  if (error instanceof ApiError && error.isValidation) {
    return firstFieldIssueMessage(error.fields, field, translate);
  }
  return undefined;
}
