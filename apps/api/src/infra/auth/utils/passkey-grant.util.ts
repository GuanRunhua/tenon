import type { GenericEndpointContext } from "better-auth";
import { APIError } from "better-auth/api";

import { TENON_ERRORS } from "@tenon/exceptions";

// One password confirmation lets the same session register one passkey within five minutes.
const PASSKEY_GRANT_TTL_MS = 5 * 60 * 1000;

// Binding the grant to the session keeps a stolen cookie without the password from using it.
function getPasskeyGrantIdentifier(sessionId: string) {
  return `passkey-registration:${sessionId}`;
}

// Registration callers translate a missing grant into a fresh password confirmation.
export function createPasskeyConfirmationRequired() {
  return APIError.from("FORBIDDEN", {
    code: TENON_ERRORS.PASSKEY_CONFIRMATION_REQUIRED.code,
    message: TENON_ERRORS.PASSKEY_CONFIRMATION_REQUIRED.message,
  });
}

// A new confirmation replaces any earlier grant of the session.
export async function issuePasskeyGrant(
  context: GenericEndpointContext,
  sessionId: string,
  userId: string,
) {
  const identifier = getPasskeyGrantIdentifier(sessionId);
  const expiresAt = new Date(Date.now() + PASSKEY_GRANT_TTL_MS);
  await context.context.internalAdapter.deleteVerificationByIdentifier(identifier);
  await context.context.internalAdapter.createVerificationValue({
    identifier,
    value: userId,
    expiresAt,
  });
  return { expiresAt: expiresAt.toISOString() };
}

// Registration options require the grant without spending it, so the browser prompt can be retried.
export async function hasPasskeyGrant(
  context: GenericEndpointContext,
  sessionId: string,
  userId: string,
) {
  const grant = await context.context.internalAdapter.findVerificationValue(
    getPasskeyGrantIdentifier(sessionId),
  );
  return grant !== null && grant.value === userId && grant.expiresAt.getTime() > Date.now();
}

// The plugin runs this only after WebAuthn verification succeeds, so a failed ceremony keeps the
// grant; saving the passkey spends it.
export async function consumePasskeyGrant({ ctx }: { ctx: GenericEndpointContext }) {
  const session = ctx.context.session;
  if (!session) {
    throw createPasskeyConfirmationRequired();
  }
  const grant = await ctx.context.internalAdapter.consumeVerificationValue(
    getPasskeyGrantIdentifier(session.session.id),
  );
  if (grant?.value !== session.user.id) {
    throw createPasskeyConfirmationRequired();
  }
}
