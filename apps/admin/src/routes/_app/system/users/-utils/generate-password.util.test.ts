import { expect, it, vi } from "vite-plus/test";

import { generatePassword } from "./generate-password.util.ts";

it("generates sixteen safe characters and rejects random bytes outside a whole alphabet multiple", () => {
  const random = vi.spyOn(crypto, "getRandomValues").mockImplementationOnce((bytes) => {
    if (!(bytes instanceof Uint8Array)) {
      throw new Error("Expected byte sampling");
    }
    bytes.fill(255);
    return bytes;
  });
  const password = generatePassword();
  expect(password).toMatch(/^[A-HJ-NP-Za-km-np-z2-9]{16}$/);
  expect(password).not.toMatch(/[0Oo1lI]/);
  expect(random.mock.calls.length).toBeGreaterThan(1);
  random.mockRestore();
});
it("has an even large-sample character distribution", () => {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
  const counts = new Map(alphabet.split("").map((character) => [character, 0]));
  for (let i = 0; i < 4000; i++) {
    for (const character of generatePassword()) {
      counts.set(character, (counts.get(character) ?? 0) + 1);
    }
  }
  const expected = 64000 / alphabet.length;
  const chiSquared = [...counts.values()].reduce(
    (sum, count) => sum + (count - expected) ** 2 / expected,
    0,
  );
  // Far above ordinary random variation; modulo-biased byte sampling fails by a wide margin.
  expect(chiSquared).toBeLessThan(150);
});
