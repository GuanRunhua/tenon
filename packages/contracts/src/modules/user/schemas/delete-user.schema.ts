import type { z } from "zod";

import { editVersionSchema } from "#/common/schemas/edit-version.schema.ts";

import { userTargetSchema } from "./user-target.schema.ts";

// A deletion returns the version it wrote; Undo sends that version back.
export const deleteUserOutputSchema = userTargetSchema.extend({ version: editVersionSchema });
export const undoDeleteUserInputSchema = deleteUserOutputSchema;

export type DeleteUserOutput = z.infer<typeof deleteUserOutputSchema>;
export type UndoDeleteUserInput = z.infer<typeof undoDeleteUserInputSchema>;
