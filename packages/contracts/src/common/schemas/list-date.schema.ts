import { z } from "zod";

// PostgreSQL has no year zero, rejects timezone displacements of sixteen hours or more and keeps
// microseconds: a nonzero digit past the sixth would be rounded, moving the bound across a row.
const listDateProfileSchema = z.string().refine((value) => {
  const offset = /[+-](\d{2}):\d{2}$/.exec(value);
  return (
    !value.startsWith("0000-") && Number(offset?.[1] ?? "0") < 16 && !/\.\d{6}0*[1-9]/.test(value)
  );
});

// Apply database-supported bounds after the caller's ISO datetime or calendar-date format check.
export function createListDateSchema(dateValue: z.ZodType<string, string>) {
  return dateValue.pipe(listDateProfileSchema);
}

export const listDateTimeSchema = createListDateSchema(z.iso.datetime({ offset: true }));
