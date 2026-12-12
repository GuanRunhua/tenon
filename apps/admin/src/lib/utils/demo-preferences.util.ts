import { z } from "zod";

import { localeSchema, preferencesSchema } from "@tenon/contracts/schemas";

const STORAGE_KEY = "tenon-demo-preferences-v1";
const demoPreferencesSchema = z.strictObject({
  version: z.literal(1),
  locale: localeSchema.optional(),
  preferences: preferencesSchema.optional(),
});
type DemoPreferences = z.infer<typeof demoPreferencesSchema>;
type DemoPreferencePatch = Omit<DemoPreferences, "version">;

let unsaved: DemoPreferences | undefined;

// Prefer the current document's choices when storage has refused the last write.
export function readDemoPreferences() {
  if (unsaved) {
    return unsaved;
  }
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null");
    return demoPreferencesSchema.safeParse(stored).data;
  } catch {
    return undefined;
  }
}

// Only validated presentation preferences survive reload; never persist the account snapshot.
export function writeDemoPreferences(patch: DemoPreferencePatch) {
  const next = demoPreferencesSchema.parse({ ...readDemoPreferences(), ...patch, version: 1 });
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    unsaved = undefined;
  } catch {
    unsaved = next;
  }
}
