import { expect, expectTypeOf, it } from "vite-plus/test";

import { TENON_ERRORS } from "./constants/tenon-errors.constants.ts";
import {
  TenonConflictException,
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

// Definition and data must stay correlated even when definitions share a semantic kind.
function checkDefinitionDataTypes() {
  new TenonConflictException(TENON_ERRORS.EMAIL_BELONGS_TO_DELETED_USER, {
    data: { userId: "id" },
  });
  // @ts-expect-error A code with no public data cannot accept another conflict code's data.
  new TenonConflictException(TENON_ERRORS.EMAIL_TAKEN, { data: { userId: "id" } });
  // @ts-expect-error Role conflicts cannot accept user conflict data.
  new TenonConflictException(TENON_ERRORS.ROLE_KEY_BELONGS_TO_DELETED_ROLE, {
    data: { userId: "id" },
  });
  // @ts-expect-error Locale-only conflicts cannot accept a deleted role identifier.
  new TenonConflictException(TENON_ERRORS.ROLE_NAME_TAKEN, {
    data: { roleId: "id", locale: "en" },
  });
}
void checkDefinitionDataTypes;

it("projects every role conflict with only its concrete public data", () => {
  const roleId = "019a17e4-3c4b-7000-8000-000000000001";
  const cases = [
    [TENON_ERRORS.ROLE_KEY_TAKEN, undefined, 22001],
    [TENON_ERRORS.ROLE_KEY_BELONGS_TO_DELETED_ROLE, { roleId }, 22002],
    [TENON_ERRORS.ROLE_NAME_TAKEN, { locale: "en" }, 22003],
    [TENON_ERRORS.ROLE_NAME_BELONGS_TO_DELETED_ROLE, { roleId, locale: "zh-CN" }, 22004],
    [TENON_ERRORS.ROLE_STATE_CONFLICT, undefined, 22005],
  ] as const;
  expect(cases).toHaveLength(5);
  for (const [definition, data, codeNumber] of cases) {
    // Validate untrusted public envelopes without widening the semantic constructor.
    const error = new TenonRemoteException({
      code: definition.code,
      kind: definition.kind,
      message: definition.message,
      codeNumber,
      ...(data && { data }),
    });
    expect(error).toMatchObject({ code: definition.code, codeNumber, kind: "conflict", data });
  }
  expect(
    toPublicError(
      new TenonConflictException(TENON_ERRORS.ROLE_NAME_TAKEN, {
        data: { locale: "zh-CN" },
      }),
      "role-request",
    ),
  ).toMatchObject({ codeNumber: 22003, data: { locale: "zh-CN" } });
});
