import { z } from "zod";

// What Undo reads back from a user deletion's audit details: the sorted keys of the roles it
// removed, recorded only when there were any.
export const userDeletionAuditSchema = z.object({
  changes: z.object({ roles: z.object({ from: z.array(z.string()) }).optional() }),
});
