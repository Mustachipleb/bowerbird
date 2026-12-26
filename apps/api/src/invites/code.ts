import { randomInt } from "node:crypto";

import { INVITE_CODE_ALPHABET, INVITE_CODE_LENGTH } from "@bowerbird/contracts";

/**
 * Invite codes: 16 characters from a confusion-free alphabet (no I/L/O/U),
 * generated with crypto-random unbiased integers. Single-use, 30-day validity
 * (spec §3.1); the code is a secret — it grants account creation, so it is
 * never listed publicly and only ever shown to its holder/inviter.
 */
export function generateInviteCode(): string {
  let code = "";
  for (let i = 0; i < INVITE_CODE_LENGTH; i += 1) {
    code += INVITE_CODE_ALPHABET[randomInt(INVITE_CODE_ALPHABET.length)];
  }
  return code;
}

/** Human-friendly display: 16 chars grouped in fours ("ABCD-1234-..."). */
export function formatInviteCode(code: string): string {
  return (code.match(/.{4}/g) ?? [code]).join("-");
}
