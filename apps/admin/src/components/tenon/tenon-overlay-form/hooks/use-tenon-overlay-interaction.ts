import { createContext, useContext } from "react";

import type { TenonOverlayInteraction } from "../types/tenon-overlay-form.types.ts";

// Provided for each opened interaction by whatever opened it, such as the route-level opener.
export const TenonOverlayInteractionContext = createContext<TenonOverlayInteraction | null>(null);

// A container lives for exactly one opened interaction, so it never runs outside one.
export function useTenonOverlayInteraction() {
  const interaction = useContext(TenonOverlayInteractionContext);
  if (!interaction) {
    throw new Error("Tenon overlay forms render only inside the interaction that opened them");
  }
  return interaction;
}
