import type { LocalizedText } from "@tenon/contracts/schemas";

// The list row a history opens from: its name heads the drawer above its email or role key.
export type AuditHistoryTarget =
  | { type: "user"; id: string; name: string; email: string }
  | { type: "role"; id: string; name: LocalizedText; key: string };
