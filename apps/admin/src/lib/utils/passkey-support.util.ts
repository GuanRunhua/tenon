// WebAuthn exists only in supporting browsers on a secure origin; without it no passkey entry is
// offered, while existing passkeys stay manageable.
export function isPasskeySupported() {
  return typeof globalThis.PublicKeyCredential === "function";
}

// Autofill also needs conditional mediation. A missing or failing check skips it silently.
export async function isPasskeyAutofillSupported() {
  if (!isPasskeySupported() || !("isConditionalMediationAvailable" in PublicKeyCredential)) {
    return false;
  }
  return PublicKeyCredential.isConditionalMediationAvailable().catch(() => false);
}
