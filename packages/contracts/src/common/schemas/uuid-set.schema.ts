import { z } from "zod";

// UUID set inputs share one bound and distinctness rule. Distinctness ignores letter case, as
// PostgreSQL compares UUID values; callers add `.min(1)` when the set cannot be empty.
export const uuidSetSchema = z
  .array(z.uuid())
  .max(100)
  .refine((ids) => new Set(ids.map((id) => id.toLowerCase())).size === ids.length);
