import { z } from "zod";

// PostgreSQL has no year zero and rejects timezone displacements of sixteen hours or more.
const listDateProfileSchema = z.string().refine((value) => {
  const offset = /[+-](\d{2}):\d{2}$/.exec(value);
  return !value.startsWith("0000-") && Number(offset?.[1] ?? "0") < 16;
});

// Apply database-supported bounds after the caller's ISO datetime or calendar-date format check.
export function createListDateSchema(dateValue: z.ZodType<string, string>) {
  return dateValue.pipe(listDateProfileSchema);
}

export const listDateTimeSchema = createListDateSchema(z.iso.datetime({ offset: true }));
