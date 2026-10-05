import { z } from "zod";

import { TABS_CACHE_VERSION } from "#/lib/constants/tabs.constants.ts";

export const pageTabSchema = z.strictObject({ path: z.string(), href: z.string() });

// Validate the envelope separately so one invalid saved address does not discard other valid tabs.
export const tabsCacheSchema = z.strictObject({
  version: z.literal(TABS_CACHE_VERSION),
  accountId: z.uuid(),
  tabs: z.array(z.unknown()),
});
