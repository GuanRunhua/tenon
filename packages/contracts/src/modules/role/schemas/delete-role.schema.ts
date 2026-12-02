import type { z } from "zod";

import { editVersionSchema } from "#/common/schemas/edit-version.schema.ts";

import { roleTargetSchema } from "./role-target.schema.ts";

// A deletion returns the version it wrote; Undo sends that version back.
export const deleteRoleOutputSchema = roleTargetSchema.extend({ version: editVersionSchema });
export const undoDeleteRoleInputSchema = deleteRoleOutputSchema;

export type DeleteRoleOutput = z.infer<typeof deleteRoleOutputSchema>;
export type UndoDeleteRoleInput = z.infer<typeof undoDeleteRoleInputSchema>;
