import type { Preferences } from "@tenon/contracts/schemas";

// The CSS family of each font a preference can choose; a new id without one fails typecheck.
export const FONT_FAMILIES = {
  geist: '"Geist Variable"',
  manrope: '"Manrope Variable"',
  figtree: '"Figtree Variable"',
} satisfies Record<NonNullable<Preferences["tokens"]["typography"]["font"]>, string>;
