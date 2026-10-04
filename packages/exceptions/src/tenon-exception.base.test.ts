import { expect, expectTypeOf, it } from "vite-plus/test";

import { TENON_ERRORS } from "./constants/tenon-errors.constants.ts";
import {
  TenonBusinessException,
  TenonCommunicationException,
  TenonException,
  TenonInternalException,
  TenonRemoteException,
} from "./tenon-exception.base.ts";
import type {
  TenonValidationException,
  TenonUnauthorizedException,
  TenonForbiddenException,
  TenonNotFoundException,
  TenonConflictException,
} from "./tenon-exception.base.ts";
import { toTenonException } from "./utils/normalize-exception.util.ts";
import { toPublicError } from "./utils/public-error.util.ts";

it("keeps semantic messages registered when a reused options object contains diagnostic text", () => {
  const options = { cause: new Error("original cause"), message: "internal override" };
  const error = new TenonBusinessException(TENON_ERRORS.PASSWORD_REUSED, options);

  expect(error.message).toBe(TENON_ERRORS.PASSWORD_REUSED.message);
  expect(error.cause).toBe(options.cause);
});

it("restores remote identity and keeps communication failures separate from server errors", () => {
  const remote = new TenonRemoteException(
    toPublicError(new TenonBusinessException(TENON_ERRORS.PASSWORD_REUSED), "remote-id"),
  );
  expect(remote).toBeInstanceOf(TenonException);
  expect(remote).toMatchObject({
    code: "PASSWORD_REUSED",
    codeNumber: 20001,
    kind: "business",
    requestId: "remote-id",
  });
  const communication = new TenonCommunicationException("network", {
    cause: new TypeError("fetch failed"),
  });
  expect(communication).toMatchObject({ kind: "communication", reason: "network" });
  expect(communication).not.toHaveProperty("codeNumber");
  expect(toTenonException(remote)).toBeInstanceOf(TenonInternalException);
  expect(toTenonException(communication)).toBeInstanceOf(TenonInternalException);
});

it("restricts constructors to definitions of their semantic kind", () => {
  expectTypeOf<TenonException["kind"]>().toEqualTypeOf<
    | "validation"
    | "unauthorized"
    | "forbidden"
    | "not_found"
    | "conflict"
    | "business"
    | "internal"
    | "rate_limited"
    | "communication"
  >();
  expectTypeOf(TENON_ERRORS.PASSWORD_REUSED).toExtend<
    ConstructorParameters<typeof TenonBusinessException>[0]
  >();
  expectTypeOf(TENON_ERRORS.BAD_REQUEST).not.toExtend<
    ConstructorParameters<typeof TenonBusinessException>[0]
  >();
  expectTypeOf(TENON_ERRORS.BAD_REQUEST).toExtend<
    ConstructorParameters<typeof TenonValidationException>[0]
  >();
  expectTypeOf(TENON_ERRORS.UNAUTHORIZED).toExtend<
    ConstructorParameters<typeof TenonUnauthorizedException>[0]
  >();
  expectTypeOf(TENON_ERRORS.FORBIDDEN).toExtend<
    ConstructorParameters<typeof TenonForbiddenException>[0]
  >();
  expectTypeOf(TENON_ERRORS.NOT_FOUND).toExtend<
    ConstructorParameters<typeof TenonNotFoundException>[0]
  >();
  expectTypeOf(TENON_ERRORS.CONFLICT).toExtend<
    ConstructorParameters<typeof TenonConflictException>[0]
  >();
  expectTypeOf(TENON_ERRORS.CONFLICT).not.toExtend<
    ConstructorParameters<typeof TenonForbiddenException>[0]
  >();
  expectTypeOf<{ message: string }>().toExtend<
    NonNullable<ConstructorParameters<typeof TenonInternalException>[0]>
  >();
  expectTypeOf<"message">().not.toExtend<
    keyof NonNullable<ConstructorParameters<typeof TenonBusinessException>[1]>
  >();
});
