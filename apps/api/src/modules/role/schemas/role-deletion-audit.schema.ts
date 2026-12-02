import { z } from "zod";

// What Undo reads back from a role deletion's audit details: the members it removed.
export const roleDeletionAuditSchema = z.object({ removedUserIds: z.array(z.uuid()) });
