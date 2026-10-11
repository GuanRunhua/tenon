import { expect, expectTypeOf, it } from "vite-plus/test";

import { AUTHORIZATION } from "#/permissions/constants/authorization.constants.ts";
import { PERMISSIONS } from "#/permissions/constants/permission-catalog.constants.ts";
import type { PERMISSION } from "#/permissions/constants/permission-catalog.constants.ts";
import type { AccessPolicy } from "#/policies/types/access-policy.types.ts";

import { accessPolicySchema } from "./access-policy.schema.ts";

it("accepts explicit public access and protected requirements without implicit authorization", () => {
  expect(accessPolicySchema.parse({ public: true })).toStrictEqual({ public: true });
  for (const authorization of [...PERMISSIONS, ...Object.values(AUTHORIZATION)]) {
    expect(accessPolicySchema.parse({ authorization })).toStrictEqual({ authorization });
    expect(
      accessPolicySchema.parse({ public: false, authorization, allowPendingPasswordSetup: false }),
    ).toStrictEqual({ public: false, authorization, allowPendingPasswordSetup: false });
  }
  expect(
    accessPolicySchema.parse({
      authorization: AUTHORIZATION.NONE,
      allowPendingPasswordSetup: true,
    }),
  ).toStrictEqual({ authorization: AUTHORIZATION.NONE, allowPendingPasswordSetup: true });
});

it.each([
  undefined,
  null,
  "public",
  {},
  { public: false },
  { authorization: undefined },
  { authorization: "unknown.read" },
  { authorization: "authenticated" },
  { authorization: AUTHORIZATION.NONE, public: "false" },
  { authorization: AUTHORIZATION.NONE, allowPendingPasswordSetup: "true" },
  { authorization: AUTHORIZATION.NONE, extra: true },
  { public: true, authorization: AUTHORIZATION.NONE },
  { public: true, authorization: undefined },
  { public: true, allowPendingPasswordSetup: true },
  { public: true, allowPendingPasswordSetup: undefined },
  { public: true, extra: true },
])("rejects malformed access policies: %j", (policy) => {
  expect(accessPolicySchema.safeParse(policy).success).toBe(false);
});

it("requires explicit authorization and keeps public policies exclusive in types", () => {
  expectTypeOf<{ public: true }>().toExtend<AccessPolicy>();
  expectTypeOf<{ authorization: typeof PERMISSION.USER.CREATE }>().toExtend<AccessPolicy>();
  expectTypeOf<{}>().not.toExtend<AccessPolicy>();
  expectTypeOf<{ public: false }>().not.toExtend<AccessPolicy>();
  expectTypeOf<{
    public: true;
    authorization: typeof AUTHORIZATION.NONE;
  }>().not.toExtend<AccessPolicy>();
  expectTypeOf<{ public: true; allowPendingPasswordSetup: true }>().not.toExtend<AccessPolicy>();
});
