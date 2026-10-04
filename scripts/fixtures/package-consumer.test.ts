import assert from "node:assert/strict";
import { realpathSync } from "node:fs";
import { createRequire, registerHooks } from "node:module";
import { fileURLToPath } from "node:url";

import type { InferRouterContractInputs, InferRouterContractOutputs } from "@orpc/contract";

import type { CompletePasswordSetupInput } from "@tenon/contracts/schemas";
import type { TenonBusinessException, TenonInternalException } from "@tenon/exceptions";

// Import schemas first so a shared output chunk cannot hide an accidental oRPC runtime dependency.
const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    assert.doesNotMatch(specifier, /^@orpc\//);
    return nextResolve(specifier, context);
  },
});
const schemas = await import("@tenon/contracts/schemas");
hooks.deregister();
const contracts = await import("@tenon/contracts");
const errors = await import("@tenon/contracts/errors");
const permissions = await import("@tenon/contracts/permissions");
const exceptions = await import("@tenon/exceptions");

assert.equal(schemas.passwordSchema.safeParse("short").success, false);
assert.equal(schemas.localeSchema.parse("zh-CN"), "zh-CN");
assert.equal(contracts.passwordSchema, schemas.passwordSchema);
assert.equal(typeof errors.base.input, "function");
assert.equal(permissions.getAccess(contracts.orpcContract.account.me), "signed-in");
assert.equal(permissions.defineAbilityFor([]).can("read", "user"), false);

// The contracts dependency and a direct consumer must resolve one physical exception implementation.
const requireFromContracts = createRequire(import.meta.resolve("@tenon/contracts"));
assert.equal(
  realpathSync(requireFromContracts.resolve("@tenon/exceptions")),
  realpathSync(fileURLToPath(import.meta.resolve("@tenon/exceptions"))),
);
const error = new exceptions.TenonBusinessException(exceptions.TENON_ERRORS.PASSWORD_REUSED);
assert.ok(error instanceof exceptions.TenonException);
assert.equal(exceptions.toPublicError(error, "packed-consumer").codeNumber, 20001);

// These constraints are compiled against installed declarations, with no workspace source available.
type Assert<Value extends true> = Value;
type Equal<Left, Right> =
  (<Value>() => Value extends Left ? 1 : 2) extends <Value>() => Value extends Right ? 1 : 2
    ? true
    : false;
type Inputs = InferRouterContractInputs<typeof contracts.orpcContract>;
type Outputs = InferRouterContractOutputs<typeof contracts.orpcContract>;
type _LocaleInput = Assert<Equal<Inputs["account"]["updateLocale"], { locale: "en" | "zh-CN" }>>;
type _SetupInput = Assert<
  Equal<Inputs["account"]["completePasswordSetup"], { newPassword: string }>
>;
type _SetupOutput = Assert<Equal<Outputs["account"]["completePasswordSetup"], void>>;
type _AccountOutput = Assert<
  Equal<
    Outputs["account"]["me"],
    {
      id: string;
      email: string;
      name: string;
      isPasswordSetupRequired: boolean;
      locale: "en" | "zh-CN";
    }
  >
>;
type _SchemaSubpath = Assert<
  Equal<CompletePasswordSetupInput, Inputs["account"]["completePasswordSetup"]>
>;
type _BusinessKind = Assert<
  Equal<ConstructorParameters<typeof TenonBusinessException>[0]["kind"], "business">
>;
type _BusinessHasNoMessage = Assert<
  Equal<
    Extract<"message", keyof NonNullable<ConstructorParameters<typeof TenonBusinessException>[1]>>,
    never
  >
>;
type _InternalMessage = Assert<
  Equal<
    NonNullable<ConstructorParameters<typeof TenonInternalException>[0]>["message"],
    string | undefined
  >
>;
