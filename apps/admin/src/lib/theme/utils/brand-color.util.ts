import { brandColorSchema } from "@tenon/contracts/schemas";

import { deriveColorCore } from "./color-core.util.ts";

// Validate account colour input before the shared browser/bootstrap derivation.
export function deriveBrandColors(hex: string) {
  return deriveColorCore(brandColorSchema.parse(hex));
}
