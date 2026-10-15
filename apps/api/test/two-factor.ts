import { createHmac } from "node:crypto";

// Generate a standard SHA-1 TOTP from the public URI; production remains entirely native.
export function createTotpCode(uri: string) {
  const key = new URL(uri).searchParams.get("secret");
  if (!key) {
    throw new Error("Missing authenticator key");
  }
  const bits = key
    .split("")
    .map((character) => {
      const value = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567".indexOf(character);
      if (value < 0) {
        throw new Error("Invalid base32 key");
      }
      return value.toString(2).padStart(5, "0");
    })
    .join("");
  const secret = Buffer.from(bits.match(/.{8}/g)?.map((byte) => parseInt(byte, 2)) ?? []);
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000)));
  const digest = createHmac("sha1", secret).update(counter).digest();
  const offset = digest[digest.length - 1];
  if (offset === undefined) {
    throw new Error("Missing digest");
  }
  return ((digest.readUInt32BE(offset & 15) & 0x7fffffff) % 1000000).toString().padStart(6, "0");
}
