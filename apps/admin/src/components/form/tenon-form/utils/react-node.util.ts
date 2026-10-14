import type { ReactNode } from "react";

// Zero is real React content; empty text and absent values have no association target.
export function hasContent(value: ReactNode): boolean {
  return value !== undefined && value !== null && typeof value !== "boolean" && value !== "";
}
