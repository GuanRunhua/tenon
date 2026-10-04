import { expect, it } from "vite-plus/test";

import { TENON_ERRORS } from "#/constants/tenon-errors.constants.ts";
import { VALIDATION_RULES } from "#/constants/validation-rules.constants.ts";
import { publicErrorSchema } from "#/schemas/public-error.schema.ts";
import {
  TenonBusinessException,
  TenonConflictException,
  TenonInternalException,
  TenonValidationException,
} from "#/tenon-exception.base.ts";
import { toTenonException } from "#/utils/normalize-exception.util.ts";
import { toPublicError } from "#/utils/public-error.util.ts";

it("normalizes unknown throws and invalid public data into internal faults", () => {
  const cause = { secret: "not public" };
  const internal = toTenonException(cause);
  expect(internal).toBeInstanceOf(TenonInternalException);
  expect(internal.cause).toBe(cause);
  const validation = new TenonValidationException(TENON_ERRORS.BAD_REQUEST, {
    data: {
      issues: [
        { path: ["newPassword"], code: VALIDATION_RULES.MIN_LENGTH.code, params: { min: 12 } },
      ],
    },
  });
  expect(toTenonException(validation)).toBe(validation);
  const dto = toPublicError(validation, "field-request");
  expect(dto.data).toStrictEqual({
    issues: [{ path: ["newPassword"], code: "MIN_LENGTH", params: { min: 12 } }],
  });
  expect(publicErrorSchema.parse(dto)).toStrictEqual(dto);
  const invalid = new TenonValidationException(TENON_ERRORS.BAD_REQUEST, {
    // @ts-expect-error -- MIN_LENGTH params are numbers; the runtime check must still reject a string.
    data: { issues: [{ path: ["newPassword"], code: "MIN_LENGTH", params: { min: "secret" } }] },
  });
  expect(toTenonException(invalid)).toBeInstanceOf(TenonInternalException);
  expect(toPublicError(invalid, "invalid-data").code).toBe("INTERNAL_SERVER_ERROR");
  expect(
    toPublicError(
      // @ts-expect-error -- PASSWORD_REUSED declares no public data; the runtime check must still reject it.
      new TenonBusinessException(TENON_ERRORS.PASSWORD_REUSED, { data: cause }),
      "unexpected-data",
    ).code,
  ).toBe("INTERNAL_SERVER_ERROR");
  expect(publicErrorSchema.safeParse({ ...dto, codeNumber: 99999 }).success).toBe(false);
  expect(publicErrorSchema.safeParse({ ...dto, stack: "private" }).success).toBe(false);
});

it("rejects cyclic or non-JSON public data without losing the internal error response", () => {
  const cyclic: { issues: unknown[] } = { issues: [] };
  cyclic.issues.push(cyclic);
  for (const data of [cyclic, { issues: 1n }, new Date()]) {
    expect(
      // @ts-expect-error -- these values are outside the issues type; the runtime check must still reject them.
      toTenonException(new TenonValidationException(TENON_ERRORS.BAD_REQUEST, { data })),
    ).toBeInstanceOf(TenonInternalException);
  }
});

it("keeps the rejected exception as the cause when its public data is invalid", () => {
  const cause = new Error("duplicate key");
  // @ts-expect-error -- CONFLICT declares no public data, so typed callers cannot attach any.
  const rejected = new TenonConflictException(TENON_ERRORS.CONFLICT, { cause, data: { id: "a" } });

  const normalized = toTenonException(rejected);

  expect(normalized).toBeInstanceOf(TenonInternalException);
  expect(normalized.cause).toBe(rejected);
  expect(normalized.message).toContain("CONFLICT");
});
