import { z } from "zod";
export const roleTargetSchema = z.strictObject({ roleId: z.uuid() });
export type RoleTarget = z.infer<typeof roleTargetSchema>;
