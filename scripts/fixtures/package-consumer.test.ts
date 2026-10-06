import assert from "node:assert/strict";
import { realpathSync } from "node:fs";
import { createRequire, registerHooks } from "node:module";
import { fileURLToPath } from "node:url";

import type { InferRouterContractInputs, InferRouterContractOutputs } from "@orpc/contract";
import { z } from "zod";

import type {
  FilterField,
  FilterFieldType,
  ListDefinition,
  ListPagination,
  User,
  UserStatus,
} from "@tenon/contracts";
import type { Permission } from "@tenon/contracts/permissions";
import type { CompletePasswordSetupInput, UpdatePreferencesInput } from "@tenon/contracts/schemas";
import type {
  TenonBusinessException,
  TenonConflictException,
  TenonInternalException,
} from "@tenon/exceptions";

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
assert.deepEqual(schemas.updatePreferencesInputSchema.parse({ layout: { tabs: false } }), {
  layout: { tabs: false },
});
assert.equal(schemas.appearanceSchema.parse({}).layout.tabMaxWidth, 200);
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
      appearance: {
        themeMode: "light" | "dark" | "system";
        brandColor: string;
        layout: {
          tabs: boolean;
          tabStyle: "browser" | "solid" | "underline";
          breadcrumb: boolean;
          pageTransition: "none" | "fade" | "fade-up" | "fade-scale";
          tabMaxWidth: number;
          contentSurface: "canvas" | "panel";
        };
      };
      permissions: Permission[];
    }
  >
>;
type _PreferencesInput = Assert<
  Equal<Inputs["account"]["updatePreferences"], UpdatePreferencesInput>
>;
type _PreferencesOutput = Assert<
  Equal<Outputs["account"]["updatePreferences"], Outputs["account"]["me"]>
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
type _ConflictData = Assert<
  Equal<
    NonNullable<ConstructorParameters<typeof TenonConflictException>[1]>["data"],
    { userId: string } | undefined
  >
>;
type _UserStatus = Assert<
  Equal<UserStatus, "active" | "password-setup-required" | "disabled" | "deleted">
>;
type _UserRow = Assert<
  Equal<
    User,
    {
      id: string;
      name: string;
      email: string;
      status: UserStatus;
      isSuperAdmin: boolean;
      createdAt: string;
    }
  >
>;
type _UserListItems = Assert<Equal<Outputs["user"]["list"]["items"][number], User>>;
type _UserListInput = Assert<
  Equal<keyof Inputs["user"]["list"], "page" | "pageSize" | "sort" | "q" | "status" | "filter">
>;
type _UserListQuickFilter = Assert<
  Equal<Exclude<Inputs["user"]["list"]["status"], undefined>, UserStatus>
>;
type _UserListSort = Assert<
  Equal<Inputs["user"]["list"]["sort"], "name" | "-name" | "createdAt" | "-createdAt" | undefined>
>;
type _UserCreateInput = Assert<
  Equal<
    Inputs["user"]["create"],
    { name: string; email: string; password: string; sendSetupEmail?: boolean }
  >
>;
type _UserResetInput = Assert<
  Equal<
    Inputs["user"]["resetPassword"],
    { userId: string; newPassword: string; sendSetupEmail?: boolean }
  >
>;
type UserWriteOperation = Exclude<keyof Outputs["user"], "list">;
type _UserWriteResults = Assert<
  {
    [Operation in UserWriteOperation]: Equal<Outputs["user"][Operation], { userId: string }>;
  }[UserWriteOperation]
>;
type _CreateSchemaSubpath = Assert<
  Equal<z.input<typeof schemas.createUserInputSchema>, Inputs["user"]["create"]>
>;

const userId = "019a17e4-3c4b-7000-8000-000000000001";
assert.deepEqual(
  schemas.createUserInputSchema.parse({
    name: " Member ",
    email: " MEMBER@EXAMPLE.TEST ",
    password: "password-1",
  }),
  { name: "Member", email: "member@example.test", password: "password-1", sendSetupEmail: false },
);
assert.deepEqual(contracts.userListDefinition.input.parse({}), {
  page: 1,
  pageSize: 20,
  sort: "-createdAt",
});
assert.equal(permissions.getAccess(contracts.orpcContract.user.list), "user.read");
assert.equal(permissions.getAccess(contracts.orpcContract.user.restore), "user.delete");
assert.deepEqual(
  contracts.getAllowedUserOperations({ id: userId, status: "active", isSuperAdmin: false }, userId),
  ["update"],
);
const deletedUserError = new exceptions.TenonConflictException(
  exceptions.TENON_ERRORS.EMAIL_BELONGS_TO_DELETED_USER,
  { data: { userId } },
);
assert.deepEqual(exceptions.toPublicError(deletedUserError, "packed-user-error"), {
  code: "EMAIL_BELONGS_TO_DELETED_USER",
  codeNumber: 21004,
  kind: "conflict",
  message: "This email address belongs to a deleted user.",
  requestId: "packed-user-error",
  data: { userId },
});

// A real external consumer must retain list-field inference using only the packed declarations.
const listItemSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  status: z.enum(["active", "disabled"]),
});
const listConfig = {
  item: listItemSchema,
  pagination: contracts.LIST_PAGINATION.OFFSET,
  search: ["name"],
  quickFilters: { status: listItemSchema.shape.status },
  filters: { name: { type: contracts.FILTER_FIELD_TYPES.TEXT } },
  sort: ["name"],
  defaultSort: "name",
} as const;
// API/Admin helpers accept a generic definition without erasing its concrete row and field types.
function acceptListDefinition<Definition extends ListDefinition>(definition: Definition) {
  return definition;
}
const offsetList = acceptListDefinition(contracts.defineListQuery(listConfig));
const cursorList = acceptListDefinition(
  contracts.defineListQuery({ ...listConfig, pagination: contracts.LIST_PAGINATION.CURSOR }),
);
const nullableSearchList = contracts.defineListQuery({
  ...listConfig,
  item: listItemSchema.extend({ alias: z.string().nullable(), nickname: z.string().optional() }),
  search: ["alias", "nickname", "status"],
});
type _NullableSearchTuple = Assert<
  Equal<typeof nullableSearchList.search, readonly ["alias", "nickname", "status"]>
>;
type _NullableSearchValue = Assert<
  Equal<z.output<typeof nullableSearchList.item>["alias"], string | null>
>;
assert.deepEqual(nullableSearchList.input.parse({ q: " Alice " }), {
  page: 1,
  pageSize: 20,
  sort: "name",
  q: "Alice",
});
const listProcedures = {
  offset: errors.base.input(offsetList.input).output(offsetList.output),
  cursor: errors.base.input(cursorList.input).output(cursorList.output),
};
type ListInputs = InferRouterContractInputs<typeof listProcedures>;
type ListOutputs = InferRouterContractOutputs<typeof listProcedures>;
type _ListPagination = Assert<Equal<ListPagination, "offset" | "cursor">>;
type _FilterFieldType = Assert<
  Equal<FilterFieldType, "text" | "number" | "date" | "enum" | "boolean">
>;
type _EnumFilterValues = Assert<
  Equal<Extract<FilterField, { type: "enum" }>["values"], readonly [string, ...string[]]>
>;
type _FilterNullable = Assert<Equal<FilterField["nullable"], true | undefined>>;
type _DeclaredFieldType = Assert<Equal<typeof offsetList.filters.name.type, "text">>;
type _ListDateInput = Assert<Equal<z.input<typeof contracts.listDateTimeSchema>, string>>;
type _ListDateOutput = Assert<Equal<z.output<typeof contracts.listDateTimeSchema>, string>>;
type _ListSort = Assert<Equal<ListInputs["offset"]["sort"], "name" | "-name" | undefined>>;
type _ListQuick = Assert<Equal<ListInputs["offset"]["status"], "active" | "disabled" | undefined>>;
type _ListItem = Assert<
  Equal<
    ListOutputs["offset"]["items"][number],
    { id: string; name: string; status: "active" | "disabled" }
  >
>;
type _OffsetInputKeys = Assert<
  Equal<keyof ListInputs["offset"], "page" | "pageSize" | "q" | "sort" | "filter" | "status">
>;
type _CursorInputKeys = Assert<
  Equal<
    keyof ListInputs["cursor"],
    "after" | "before" | "pageSize" | "q" | "sort" | "filter" | "status"
  >
>;
type _CursorOutputKeys = Assert<
  Equal<
    keyof ListOutputs["cursor"]["pagination"],
    "pageSize" | "hasNextPage" | "hasPreviousPage" | "startCursor" | "endCursor"
  >
>;
type _FilterFields = Assert<
  Equal<
    Extract<
      NonNullable<ListInputs["offset"]["filter"]>["rules"][number],
      { field: string }
    >["field"],
    "name"
  >
>;

assert.deepEqual(offsetList.input.parse({ page: -1, pageSize: 200, q: " Alice " }), {
  page: 1,
  pageSize: 100,
  sort: "name",
  q: "Alice",
});
assert.deepEqual(cursorList.input.parse({}), { pageSize: 20, sort: "name" });
assert.equal(cursorList.input.parse({ after: "x".repeat(2000) }).after, "x".repeat(2000));
const supportedListDate = "2026-10-04T15:59:00.123456+15:59";
assert.equal(contracts.listDateTimeSchema.parse(supportedListDate), supportedListDate);
assert.equal(contracts.listDateTimeSchema.safeParse("0000-01-01T00:00:00Z").success, false);
assert.equal(contracts.listDateTimeSchema.safeParse("2026-10-04T00:00:00+16:00").success, false);
assert.equal(offsetList.pagination, "offset");
assert.equal(cursorList.pagination, "cursor");
assert.equal(
  offsetList.input.safeParse({
    filter: { combinator: "and", rules: [{ field: "name", operator: "contains", value: "Alice" }] },
  }).success,
  true,
);
assert.equal(
  offsetList.input.safeParse({
    filter: { combinator: "and", rules: [{ field: "status", operator: "=", value: "active" }] },
  }).success,
  false,
);

// Compile invalid declarations without constructing them during the runtime probe.
function _assertPackedListConstraints() {
  const emptyEnum = {
    ...listConfig,
    filters: { name: { type: contracts.FILTER_FIELD_TYPES.ENUM, values: [] } },
  } as const;
  // @ts-expect-error Enum declarations require a nonempty values tuple.
  contracts.defineListQuery(emptyEnum);
  const falseNullable = {
    ...listConfig,
    filters: { name: { type: contracts.FILTER_FIELD_TYPES.TEXT, nullable: false } },
  } as const;
  // @ts-expect-error Nullable is an opt-in true marker, not an arbitrary boolean.
  contracts.defineListQuery(falseNullable);
  const nonTextConfig = {
    ...listConfig,
    item: listItemSchema.extend({
      createdAt: z.date(),
      verified: z.boolean(),
      count: z.number(),
      empty: z.null(),
      missing: z.undefined(),
      mixed: z.union([z.string(), z.number()]),
    }),
  };
  // @ts-expect-error Packed declarations reject Date-output search fields.
  contracts.defineListQuery({ ...nonTextConfig, search: ["createdAt"] });
  // @ts-expect-error Packed declarations reject boolean-output search fields.
  contracts.defineListQuery({ ...nonTextConfig, search: ["verified"] });
  // @ts-expect-error Packed declarations reject number-output search fields.
  contracts.defineListQuery({ ...nonTextConfig, search: ["count"] });
  // @ts-expect-error Packed declarations reject null-only search fields.
  contracts.defineListQuery({ ...nonTextConfig, search: ["empty"] });
  // @ts-expect-error Packed declarations reject undefined-only search fields.
  contracts.defineListQuery({ ...nonTextConfig, search: ["missing"] });
  // @ts-expect-error Packed declarations reject mixed string and number outputs.
  contracts.defineListQuery({ ...nonTextConfig, search: ["mixed"] });
  const invalid = {
    ...listConfig,
    filters: { password: { type: contracts.FILTER_FIELD_TYPES.TEXT } },
  } as const;
  // @ts-expect-error Packed declarations reject filter keys outside returned items.
  contracts.defineListQuery(invalid);
  // @ts-expect-error Packed declarations keep the default sort within the actual whitelist.
  contracts.defineListQuery({ ...listConfig, defaultSort: "status" });
  const overlapping = {
    ...listConfig,
    filters: { status: { type: contracts.FILTER_FIELD_TYPES.TEXT } },
  } as const;
  // @ts-expect-error Packed declarations reject quick and advanced field collisions.
  contracts.defineListQuery(overlapping);
}

// Calendar filters retain closed day bounds; the default instant schema retains half-open bounds.
const calendarFilterSchema = contracts.createFilterTreeSchema(
  contracts.userListDefinition.filters,
  { dateValue: z.iso.date() },
);
const sameDayFilter = {
  combinator: "and",
  rules: [{ field: "createdAt", operator: "between", value: ["2026-10-04", "2026-10-04"] }],
};
assert.deepEqual(calendarFilterSchema.parse(sameDayFilter), sameDayFilter);
assert.equal(
  calendarFilterSchema.safeParse({
    combinator: "and",
    rules: [{ field: "createdAt", operator: "between", value: ["2026-10-05", "2026-10-04"] }],
  }).success,
  false,
);
assert.equal(
  contracts.createFilterTreeSchema(contracts.userListDefinition.filters).safeParse({
    combinator: "and",
    rules: [
      {
        field: "createdAt",
        operator: "between",
        value: ["2026-10-04T00:00:00Z", "2026-10-04T00:00:00Z"],
      },
    ],
  }).success,
  false,
);
