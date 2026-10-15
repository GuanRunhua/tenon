import { createHash, generateKeyPairSync, randomBytes, randomInt, sign } from "node:crypto";
import type { KeyObject } from "node:crypto";

import { expect } from "vite-plus/test";
import { z } from "zod";

import { createAuthRequest, getSessionCookie, TEST_ORIGIN } from "./runtime.ts";

// A software ES256 authenticator: it answers WebAuthn ceremonies as a browser hands them to the
// server, with "none" attestation and the all-zero AAGUID that platforms send.
type CborValue = number | string | Uint8Array | Map<number | string, CborValue>;

function encodeHead(major: number, value: number) {
  if (value < 24) {
    return Buffer.from([(major << 5) | value]);
  }
  if (value < 0x100) {
    return Buffer.from([(major << 5) | 24, value]);
  }
  const head = Buffer.alloc(3);
  head[0] = (major << 5) | 25;
  head.writeUInt16BE(value, 1);
  return head;
}

function encodeCbor(value: CborValue): Buffer {
  if (typeof value === "number") {
    return value >= 0 ? encodeHead(0, value) : encodeHead(1, -1 - value);
  }
  if (typeof value === "string") {
    const bytes = Buffer.from(value, "utf8");
    return Buffer.concat([encodeHead(3, bytes.length), bytes]);
  }
  if (value instanceof Uint8Array) {
    return Buffer.concat([encodeHead(2, value.length), value]);
  }
  return Buffer.concat([
    encodeHead(5, value.size),
    ...[...value].flatMap(([key, entry]) => [encodeCbor(key), encodeCbor(entry)]),
  ]);
}

function sha256(data: Buffer) {
  return createHash("sha256").update(data).digest();
}

// User present, user verified, backup eligible and backed up: a synced passkey.
const ASSERTION_FLAGS = 0x01 | 0x04 | 0x08 | 0x10;
const ATTESTED_CREDENTIAL_FLAG = 0x40;

export type SoftwarePasskey = { credentialId: Buffer; privateKey: KeyObject; rpId: string };

// The registration response navigator.credentials.create() would produce for these options.
export function createPasskeyCredential(rpId: string, challenge: string, origin = TEST_ORIGIN) {
  const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  const { x, y } = publicKey.export({ format: "jwk" });
  if (!x || !y) {
    throw new Error("Expected an EC public key");
  }
  const credentialId = randomBytes(16);
  const credentialIdLength = Buffer.alloc(2);
  credentialIdLength.writeUInt16BE(credentialId.length);
  const authenticatorData = Buffer.concat([
    sha256(Buffer.from(rpId)),
    Buffer.from([ASSERTION_FLAGS | ATTESTED_CREDENTIAL_FLAG]),
    Buffer.alloc(4),
    Buffer.alloc(16),
    credentialIdLength,
    credentialId,
    encodeCbor(
      new Map<number, CborValue>([
        [1, 2],
        [3, -7],
        [-1, 1],
        [-2, Buffer.from(x, "base64url")],
        [-3, Buffer.from(y, "base64url")],
      ]),
    ),
  ]);
  const clientDataJSON = Buffer.from(
    JSON.stringify({ type: "webauthn.create", challenge, origin, crossOrigin: false }),
  );
  const attestationObject = encodeCbor(
    new Map<string, CborValue>([
      ["fmt", "none"],
      ["attStmt", new Map()],
      ["authData", authenticatorData],
    ]),
  );
  return {
    passkey: { credentialId, privateKey, rpId },
    response: {
      id: credentialId.toString("base64url"),
      rawId: credentialId.toString("base64url"),
      type: "public-key",
      response: {
        clientDataJSON: clientDataJSON.toString("base64url"),
        attestationObject: attestationObject.toString("base64url"),
        transports: ["internal", "hybrid"],
      },
      clientExtensionResults: {},
      authenticatorAttachment: "platform",
    },
  };
}

// The assertion navigator.credentials.get() would produce; synced passkeys keep counter zero.
export function createPasskeyAssertion(
  passkey: SoftwarePasskey,
  challenge: string,
  origin = TEST_ORIGIN,
) {
  const authenticatorData = Buffer.concat([
    sha256(Buffer.from(passkey.rpId)),
    Buffer.from([ASSERTION_FLAGS]),
    Buffer.alloc(4),
  ]);
  const clientDataJSON = Buffer.from(
    JSON.stringify({ type: "webauthn.get", challenge, origin, crossOrigin: false }),
  );
  const signature = sign("sha256", Buffer.concat([authenticatorData, sha256(clientDataJSON)]), {
    key: passkey.privateKey,
    dsaEncoding: "der",
  });
  return {
    id: passkey.credentialId.toString("base64url"),
    rawId: passkey.credentialId.toString("base64url"),
    type: "public-key",
    response: {
      clientDataJSON: clientDataJSON.toString("base64url"),
      authenticatorData: authenticatorData.toString("base64url"),
      signature: signature.toString("base64url"),
    },
    clientExtensionResults: {},
    authenticatorAttachment: "platform",
  };
}

type Send = (request: Request) => Promise<Response>;

// Random addresses keep these flows, from any test file, clear of Better Auth's per-path limits.
export function requestPasskeyAuth(send: Send, path: string, body?: unknown, cookie = "") {
  const address = `198.${randomInt(18, 20)}.${randomInt(256)}.${randomInt(1, 255)}`;
  return send(createAuthRequest(`/api/auth${path}`, body, { cookie, "x-real-ip": address }));
}

const registrationOptionsSchema = z.object({
  challenge: z.string(),
  rp: z.object({ id: z.string(), name: z.string() }),
  user: z.object({ name: z.string() }),
});
const authenticationOptionsSchema = z.object({ challenge: z.string(), rpId: z.string() });

// Registration options carry the signed challenge cookie the verification request must return.
export async function requestRegistrationOptions(send: Send, cookie: string, name = "Label") {
  const response = await requestPasskeyAuth(
    send,
    `/passkey/generate-register-options?name=${encodeURIComponent(name)}`,
    undefined,
    cookie,
  );
  if (response.status !== 200) {
    return { response, options: undefined, cookie };
  }
  return {
    response,
    options: registrationOptionsSchema.parse(await response.json()),
    cookie: `${cookie}; ${getSessionCookie(response)}`,
  };
}

// The complete Admin flow: confirm the password, fetch options, answer them and save the passkey.
export async function registerPasskey(
  send: Send,
  account: { cookie: string; password: string },
  name: string,
) {
  const confirmed = await requestPasskeyAuth(
    send,
    "/tenon/passkey/confirm-password",
    { password: account.password },
    account.cookie,
  );
  expect(confirmed.status).toBe(200);
  const { options, cookie } = await requestRegistrationOptions(send, account.cookie, name);
  if (!options) {
    throw new Error("Expected registration options");
  }
  const credential = createPasskeyCredential(options.rp.id, options.challenge);
  const saved = await requestPasskeyAuth(
    send,
    "/passkey/verify-registration",
    { response: credential.response, name },
    cookie,
  );
  expect(saved.status).toBe(200);
  return credential.passkey;
}

// Passkey sign-in as the guest page performs it, starting without a session.
export async function signInWithPasskey(
  send: Send,
  passkey: SoftwarePasskey,
  createAssertion = createPasskeyAssertion,
) {
  const optionsResponse = await requestPasskeyAuth(send, "/passkey/generate-authenticate-options");
  expect(optionsResponse.status).toBe(200);
  const options = authenticationOptionsSchema.parse(await optionsResponse.json());
  return requestPasskeyAuth(
    send,
    "/passkey/verify-authentication",
    { response: createAssertion(passkey, options.challenge) },
    getSessionCookie(optionsResponse),
  );
}
