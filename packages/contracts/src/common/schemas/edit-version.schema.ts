import { z } from "zod";

// A record's edit version; an editor sends the version it was opened from.
export const editVersionSchema = z.int().nonnegative();
