import { z } from "zod";

export const userTargetSchema = z.strictObject({ userId: z.uuid() });

export type UserTarget = z.infer<typeof userTargetSchema>;
