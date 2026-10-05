const PASSWORD_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";

// Reject the incomplete byte range so every readable character has the same probability.
export function generatePassword() {
  const limit = 256 - (256 % PASSWORD_ALPHABET.length);
  let password = "";
  while (password.length < 16) {
    for (const byte of crypto.getRandomValues(new Uint8Array(32))) {
      if (byte < limit && password.length < 16) {
        password += PASSWORD_ALPHABET.charAt(byte % PASSWORD_ALPHABET.length);
      }
    }
  }
  return password;
}
