import assert from "node:assert/strict";
import { realpathSync } from "node:fs";
import { createRequire, registerHooks } from "node:module";
import { fileURLToPath } from "node:url";

import type { InferRouterContractInputs, InferRouterContractOutputs } from "@orpc/contract";
import { z } from "zod";

import type {
  AuditAction,
  AuditLog,
  EmailMessage,
  FilterField,
  ValueType,
  SearchConfig,
  SearchFields,
  ListPagination,
  User,
  UserOperation,
  UserStatus,
} from "@tenon/contracts";
import type { Authorization, Permission } from "@tenon/contracts/permissions";
import type { AccessPolicy } from "@tenon/contracts/policies";
import type { CompletePasswordSetupInput, UpdatePreferencesInput } from "@tenon/contracts/schemas";
import type { CurrentEmailTemplateKey } from "@tenon/email-templates";
import type {
  TENON_ERRORS,
  TenonBusinessException,
  TenonInternalException,
} from "@tenon/exceptions";

// Load all pure entries before the root so cached chunks cannot hide transport dependencies.
const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    assert.doesNotMatch(
      specifier,
      /^(?:@orpc\/|hono(?:\/|$)|react(?:-dom)?(?:\/|$)|react-email(?:\/|$)|@react-email\/ui(?:\/|$))/,
    );
    return nextResolve(specifier, context);
  },
});
const email = await import("@tenon/email-templates");
const schemas = await import("@tenon/contracts/schemas");
const permissions = await import("@tenon/contracts/permissions");
const policies = await import("@tenon/contracts/policies");
hooks.deregister();
const contracts = await import("@tenon/contracts");
const errors = await import("@tenon/contracts/errors");
const exceptions = await import("@tenon/exceptions");

assert.equal(schemas.passwordSchema.safeParse("short").success, false);
assert.equal(schemas.localeSchema.parse("zh-CN"), "zh-CN");
assert.deepEqual(
  schemas.updatePreferencesInputSchema.parse({ layout: { isTabBarVisible: false } }),
  {
    layout: { isTabBarVisible: false },
  },
);
assert.equal(schemas.preferencesSchema.parse({}).layout.tabMaxWidth, 200);
assert.deepEqual(schemas.preferencesSchema.parse({}).form, {});
assert.deepEqual(
  schemas.updatePreferencesInputSchema.parse({
    form: { size: null, hasColon: false },
    tokens: { radius: { basePx: 0 }, typography: { rootFontSizePx: null } },
  }),
  {
    form: { size: null, hasColon: false },
    tokens: { radius: { basePx: 0 }, typography: { rootFontSizePx: null } },
  },
);
assert.equal(schemas.preferencesSchema.safeParse({ form: { size: null } }).success, false);
assert.equal(schemas.updatePreferencesInputSchema.safeParse({ form: {} }).success, false);
assert.equal(contracts.passwordSchema, schemas.passwordSchema);
assert.equal(typeof errors.base.input, "function");
assert.deepEqual(
  contracts.getAccess(contracts.orpcContract.account.me),
  policies.ACCOUNT_POLICIES.me,
);
assert.equal(permissions.defineAbilityFor([]).can("read", "user"), false);
assert.deepEqual(permissions.PERMISSIONS, [
  "user.read",
  "user.create",
  "user.update",
  "user.disable",
  "user.revokeSessions",
  "user.delete",
  "role.read",
  "auditLog.read",
  "email.read",
]);
assert.equal(new Set(permissions.PERMISSIONS).size, 9);
assert.deepEqual(schemas.USER_STATUSES, Object.values(schemas.USER_STATUS));
assert.equal(
  permissions.hasPermission(
    permissions.defineAbilityFor([permissions.PERMISSION.USER.READ]),
    permissions.PERMISSION.USER.READ,
  ),
  true,
);
assert.equal(
  permissions.isAuthorized(
    { ability: permissions.defineAbilityFor(permissions.PERMISSIONS), isSuperAdmin: false },
    permissions.AUTHORIZATION.SUPER_ADMIN,
  ),
  false,
);
assert.equal(
  policies.accessPolicySchema.safeParse({
    public: true,
    authorization: permissions.AUTHORIZATION.NONE,
  }).success,
  false,
);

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
type _Authorization = Assert<
  Equal<
    Authorization,
    | "user.read"
    | "user.create"
    | "user.update"
    | "user.disable"
    | "user.revokeSessions"
    | "user.delete"
    | "role.read"
    | "auditLog.read"
    | "email.read"
    | "none"
    | "super-admin"
  >
>;
type _PolicyCreateKey = Assert<
  Equal<typeof policies.USER_POLICIES.create.authorization, "user.create">
>;
type _NamedUserStatus = Assert<Equal<typeof schemas.USER_STATUS.ACTIVE, "active">>;
// Public/protected exclusivity must survive declaration emission and predeclared objects.
function checkPackedPolicyTypes() {
  const publicPolicy: AccessPolicy = { public: true };
  const protectedPolicy: AccessPolicy = { authorization: permissions.AUTHORIZATION.NONE };
  // @ts-expect-error A protected policy must name its authorization requirement.
  const missingAuthorization: AccessPolicy = {};
  const mixedPolicy = { public: true, authorization: permissions.AUTHORIZATION.NONE } as const;
  // @ts-expect-error Public policies cannot carry protected authorization.
  const invalidPublic: AccessPolicy = mixedPolicy;
  // @ts-expect-error Account-state exceptions apply only to protected policies.
  const publicSetupException: AccessPolicy = { public: true, allowPendingPasswordSetup: true };
  // @ts-expect-error A retired requirement is not a current policy.
  const retiredPolicy: AccessPolicy = { authorization: "authenticated" };
  void [
    publicPolicy,
    protectedPolicy,
    missingAuthorization,
    invalidPublic,
    publicSetupException,
    retiredPolicy,
  ];
}
void checkPackedPolicyTypes;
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
      lastSignInAt: string | null;
      isPasswordSetupRequired: boolean;
      isSuperAdmin: boolean;
      locale: "en" | "zh-CN";
      preferences: {
        themeMode: "light" | "dark" | "system";
        themePreset: "tenon-original" | "native-desk" | "baseline" | "enterprise-grid";
        tokens: {
          colors: {
            primary: string;
            info: string;
            success: string;
            warning: string;
            error: string;
          };
          colorPolicy: {
            isColorRecommendationEnabled: boolean;
            isInfoFollowingPrimary: boolean;
            isGrayscaleEnabled: boolean;
          };
          typography: {
            rootFontSizePx: number | null;
            font: "geist" | "manrope" | "figtree" | null;
          };
          radius: { basePx: number };
        };
        components: {
          watermark: {
            isEnabled: boolean;
            text: string;
            hasAccountName: boolean;
            hasTime: boolean;
          };
        };
        form: {
          layout?: "horizontal" | "vertical" | "inline";
          labelWidth?: number;
          labelAlign?: "left" | "right";
          requiredMark?: "default" | "optional" | "hidden" | "tag";
          variant?: "outlined" | "filled" | "borderless" | "underlined";
          size?: "small" | "medium" | "large";
          labelWrap?: "wrap" | "ellipsis";
          hasColon?: boolean;
        };
        layout: {
          isTabBarVisible: boolean;
          tabStyle: "browser" | "solid" | "underline";
          isBreadcrumbVisible: boolean;
          pageTransition:
            | "none"
            | "fade"
            | "slide"
            | "push"
            | "zoom"
            | "iris"
            | "wipe"
            | "bands"
            | "stack"
            | "flow"
            | "chop"
            | "random"
            | "fade-up"
            | "fade-scale";
          tabMaxWidth: number;
          contentSurface: "canvas" | "panel";
          navigationMode:
            | "vertical"
            | "horizontal"
            | "top-hybrid-header-first"
            | "top-hybrid-sidebar-first"
            | "vertical-mix"
            | "vertical-hybrid-header-first";
          headerHeight: number;
          sidebarExpandedWidth: number;
          sidebarCollapsedWidth: number;
          subpanelWidth: number;
          isSubpanelPinned: boolean;
          scrollMode: "content" | "layout";
          isHeaderAndTabsFixed: boolean;
          tabHeight: number | null;
          isMiddleClickCloseEnabled: boolean;
          isTabRestorationEnabled: boolean;
          isFooterVisible: boolean;
          footerMinHeight: number;
          isFooterFixed: boolean;
          hasBreadcrumbIcons: boolean;
          isDarkSidebarEnabled: boolean;
          isThemeSwitchVisible: boolean;
          isLanguageSwitchVisible: boolean;
          isNavigationSearchVisible: boolean;
        };
      };
      permissions: Permission[];
    }
  >
>;
type _FormDeletion = Assert<
  Equal<
    NonNullable<Inputs["account"]["updatePreferences"]["form"]>["hasColon"],
    boolean | null | undefined
  >
>;
type _FormRead = Assert<
  Equal<Outputs["account"]["me"]["preferences"]["form"]["hasColon"], boolean | undefined>
>;
type _FontFollow = Assert<
  Equal<
    NonNullable<
      NonNullable<Inputs["account"]["updatePreferences"]["tokens"]>["typography"]
    >["rootFontSizePx"],
    number | null | undefined
  >
>;
type _TabAuto = Assert<
  Equal<
    NonNullable<Inputs["account"]["updatePreferences"]["layout"]>["tabHeight"],
    number | null | undefined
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
// Keep definition/data correlation intact in emitted declarations.
function checkPackedConflictTypes() {
  new exceptions.TenonConflictException(exceptions.TENON_ERRORS.ROLE_NAME_TAKEN, {
    data: { locale: "en" },
  });
  // @ts-expect-error Codes without data cannot borrow another conflict's fields.
  new exceptions.TenonConflictException(exceptions.TENON_ERRORS.EMAIL_TAKEN, {
    data: { userId: "id" },
  });
  // @ts-expect-error Deleted-role errors require a role identifier, not a user identifier.
  new exceptions.TenonConflictException(exceptions.TENON_ERRORS.ROLE_KEY_BELONGS_TO_DELETED_ROLE, {
    data: { userId: "id" },
  });
  // @ts-expect-error Locale-only errors do not accept deleted-role data.
  new exceptions.TenonConflictException(exceptions.TENON_ERRORS.ROLE_NAME_TAKEN, {
    data: { roleId: "id", locale: "en" },
  });
}
void checkPackedConflictTypes;
type _UserStatus = Assert<
  Equal<UserStatus, "active" | "password-setup-required" | "disabled" | "deleted">
>;
type _AllowedUserOperations = Assert<
  Equal<ReturnType<typeof contracts.getAllowedUserOperations>, UserOperation[]>
>;
type _UserOperationRejection = Assert<
  Equal<
    Exclude<ReturnType<typeof contracts.getUserOperationRejection>, null>,
    (typeof TENON_ERRORS)["USER_PROTECTED" | "USER_STATE_CONFLICT"]
  >
>;
type _UserOperationAllowance = Assert<
  Equal<Extract<ReturnType<typeof contracts.getUserOperationRejection>, null>, null>
>;
type _UserOperationRejectionInputs = Assert<
  Equal<
    Parameters<typeof contracts.getUserOperationRejection>,
    [Pick<User, "id" | "status" | "isSuperAdmin" | "lastSignInAt">, string, UserOperation]
  >
>;
// Consumers narrow the registry result directly into the existing semantic constructors.
function checkPackedUserOperationTypes(operation: UserOperation) {
  const target = {
    id: "target",
    status: schemas.USER_STATUS.ACTIVE,
    isSuperAdmin: false,
    lastSignInAt: null,
  };
  const rejection = contracts.getUserOperationRejection(target, "actor", operation);
  if (rejection?.kind === "forbidden") {
    new exceptions.TenonForbiddenException(rejection);
  } else if (rejection) {
    new exceptions.TenonConflictException(rejection);
  }
  // @ts-expect-error Creation is not an operation on an existing user.
  contracts.getUserOperationRejection(target, "actor", "create");
  // @ts-expect-error Targets must use the shared lifecycle statuses.
  contracts.getUserOperationRejection({ ...target, status: "inactive" }, "actor", "update");
}
void checkPackedUserOperationTypes;
type _UserRow = Assert<
  Equal<
    User,
    {
      id: string;
      name: string;
      email: string;
      status: UserStatus;
      isSuperAdmin: boolean;
      twoFactorEnabled: boolean;
      roles: { id: string; key: string; name: { en: string; "zh-CN"?: string } }[];
      createdAt: string;
      lastSignInAt: string | null;
      version: number;
    }
  >
>;
type _UserListItems = Assert<Equal<Exclude<Outputs["user"]["list"]["items"][number], User>, never>>;
type _UserListItemCompleteness = Assert<
  Equal<Exclude<User, Outputs["user"]["list"]["items"][number]>, never>
>;
type _UserListCursorMode = Assert<
  Equal<Extract<Inputs["user"]["list"], { pagination: "cursor" }>["pagination"], "cursor">
>;
type _UserListStatus = Assert<
  Equal<Outputs["user"]["list"]["items"][number]["status"], UserStatus>
>;
type _UserListSort = Assert<
  Equal<
    Inputs["user"]["list"]["sort"],
    "name" | "-name" | "createdAt" | "-createdAt" | "lastSignInAt" | "-lastSignInAt" | undefined
  >
>;
type _UserCreateInput = Assert<
  Equal<Inputs["user"]["create"], { name: string; email: string; password: string }>
>;
type _RemovedCreateMailFlag = Assert<
  Equal<Extract<keyof Inputs["user"]["create"], "sendSetupEmail">, never>
>;
type _UserResetInput = Assert<
  Equal<
    Inputs["user"]["resetPassword"],
    { userId: string; newPassword: string; isPasswordResetEmailRequested?: boolean }
  >
>;
type _UserResetOutput = Assert<
  Equal<
    Outputs["user"]["resetPassword"],
    { userId: string; passwordResetEmailStatus?: "sent" | "failed" }
  >
>;
type _RemovedSetupEmailProcedure = Assert<
  Equal<Extract<keyof Outputs["user"], "sendSetupEmail">, never>
>;
type UserWriteOperation = Exclude<keyof Outputs["user"], "list" | "resetPassword" | "delete">;
type _UserDeleteOutput = Assert<
  Equal<Outputs["user"]["delete"], { userId: string; version: number }>
>;
type _UserUndoDeleteInput = Assert<
  Equal<Inputs["user"]["undoDelete"], { userId: string; version: number }>
>;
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
  { name: "Member", email: "member@example.test", password: "password-1" },
);
assert.equal(
  schemas.createUserInputSchema.safeParse({
    name: "Member",
    email: "member@example.test",
    password: "password-1",
    sendSetupEmail: true,
  }).success,
  false,
);
assert.deepEqual(contracts.userSearchConfig.input.parse({}), {
  pagination: "offset",
  page: 1,
  pageSize: 20,
  sort: "-createdAt",
});
assert.deepEqual(
  contracts.getAccess(contracts.orpcContract.user.list),
  policies.USER_POLICIES.list,
);
assert.deepEqual(
  contracts.getAccess(contracts.orpcContract.user.restore),
  policies.USER_POLICIES.restore,
);
assert.deepEqual(
  contracts.getAllowedUserOperations(
    { id: userId, status: schemas.USER_STATUS.ACTIVE, isSuperAdmin: false, lastSignInAt: null },
    userId,
  ),
  ["update", "setRoles"],
);
assert.equal(
  contracts.getUserOperationRejection(
    { id: userId, status: schemas.USER_STATUS.ACTIVE, isSuperAdmin: false, lastSignInAt: null },
    userId,
    "update",
  ),
  null,
);
assert.equal(
  contracts.getUserOperationRejection(
    { id: userId, status: schemas.USER_STATUS.DELETED, isSuperAdmin: false, lastSignInAt: null },
    userId,
    "disable",
  ),
  exceptions.TENON_ERRORS.USER_PROTECTED,
);
assert.equal(
  contracts.getUserOperationRejection(
    { id: userId, status: schemas.USER_STATUS.DELETED, isSuperAdmin: false, lastSignInAt: null },
    "actor",
    "sendWelcomeEmail",
  ),
  exceptions.TENON_ERRORS.USER_STATE_CONFLICT,
);
assert.equal(
  contracts.getUserOperationRejection(
    { id: userId, status: schemas.USER_STATUS.DISABLED, isSuperAdmin: false, lastSignInAt: null },
    "actor",
    "sendWelcomeEmail",
  ),
  exceptions.TENON_ERRORS.USER_STATE_CONFLICT,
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

// These declarations are checked only against the packed package, including keyed field inference.
const listItemSchema = z.object({
  id: z.uuid(),
  name: z.string().nullable(),
  status: z.enum(["active", "disabled"]),
  count: z.number(),
});
const listDeclaration = {
  item: listItemSchema,
  fields: {
    name: { valueType: contracts.VALUE_TYPES.TEXT, keyword: true, filter: true, sort: true },
    status: { valueType: contracts.VALUE_TYPES.ENUM, filter: true },
    count: { valueType: contracts.VALUE_TYPES.NUMBER, filter: true },
  },
  defaultSort: "name",
} as const;
function acceptSearchConfig<Config extends SearchConfig>(config: Config) {
  return config;
}
const searchConfig = acceptSearchConfig(contracts.createSearchConfig(listDeclaration));
const listProcedures = { list: errors.base.input(searchConfig.input).output(searchConfig.output) };
type ListInputs = InferRouterContractInputs<typeof listProcedures>;
type ListOutputs = InferRouterContractOutputs<typeof listProcedures>;
type _ListPagination = Assert<Equal<ListPagination, "offset" | "cursor">>;
type _ValueType = Assert<
  Equal<
    ValueType,
    "text" | "number" | "date" | "dateTime" | "money" | "enum" | "boolean" | "reference"
  >
>;
type _EnumFilterValues = Assert<
  Equal<Extract<FilterField, { type: "enum" }>["values"], readonly [string, ...string[]]>
>;
type _DeclaredFieldType = Assert<Equal<typeof searchConfig.filters.name.type, "text">>;
type _ListSort = Assert<Equal<ListInputs["list"]["sort"], "name" | "-name" | undefined>>;
type _ListItem = Assert<
  Equal<
    ListOutputs["list"]["items"][number],
    { id: string; name: string | null; status: "active" | "disabled"; count: number }
  >
>;
type _FilterFields = Assert<
  Equal<
    Extract<NonNullable<ListInputs["list"]["filter"]>["rules"][number], { field: string }>["field"],
    "name" | "status" | "count"
  >
>;
type _CursorDiscriminator = Assert<
  Equal<
    Extract<z.output<typeof searchConfig.input>, { pagination: "cursor" }>["pagination"],
    "cursor"
  >
>;
type _OffsetPage = Assert<
  Equal<z.output<typeof searchConfig.offsetOutput>["pagination"]["page"], number>
>;
type _CursorPage = Assert<
  Equal<z.output<typeof searchConfig.cursorOutput>["pagination"]["endCursor"], string | null>
>;
assert.deepEqual(searchConfig.input.parse({ page: -1, pageSize: 200, q: " Alice " }), {
  pagination: "offset",
  page: 1,
  pageSize: 100,
  sort: "name",
  q: "Alice",
});
assert.deepEqual(searchConfig.input.parse({}), searchConfig.input.parse({ pagination: "offset" }));
assert.deepEqual(searchConfig.input.parse({ pagination: "cursor" }), {
  pagination: "cursor",
  pageSize: 20,
  sort: "name",
});
assert.equal(
  searchConfig.input.parse({ pagination: "cursor", after: "x".repeat(2000) }).after,
  "x".repeat(2000),
);
assert.equal(searchConfig.input.safeParse({ after: "wrong-mode" }).success, false);
assert.equal(searchConfig.input.safeParse({ pagination: "cursor", page: 1 }).success, false);
assert.equal(
  searchConfig.cursorOutput.safeParse({
    items: [],
    pagination: {
      page: 1,
      pageSize: 20,
      total: 0,
      pageCount: 0,
      hasNextPage: false,
      hasPreviousPage: false,
    },
  }).success,
  false,
);
const supportedListDate = "2026-10-04T15:59:00.123456+15:59";
assert.equal(contracts.dateTimeSchema.parse(supportedListDate), supportedListDate);
assert.equal(contracts.dateTimeSchema.safeParse("0000-01-01T00:00:00Z").success, false);
assert.equal(contracts.dateTimeSchema.safeParse("2026-10-04T00:00:00+16:00").success, false);

// Calendar filters retain closed day bounds; the default instant schema retains half-open bounds.
const calendarFilterSchema = contracts.createFilterTreeSchema(contracts.userSearchConfig.filters, {
  dateValue: z.iso.date(),
});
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
  contracts.createFilterTreeSchema(contracts.userSearchConfig.filters).safeParse({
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

const formattedConfig = contracts.createSearchConfig({
  item: z.object({ id: z.uuid(), instant: z.iso.datetime({ offset: true }), amount: z.string() }),
  fields: {
    instant: { valueType: contracts.VALUE_TYPES.DATE, filter: true, sort: true },
    amount: { valueType: contracts.VALUE_TYPES.MONEY, filter: true },
  },
  defaultSort: "instant",
});
type _DateQueryKind = Assert<Equal<typeof formattedConfig.filters.instant.type, "dateTime">>;
type _MoneyQueryKind = Assert<Equal<typeof formattedConfig.filters.amount.type, "number">>;
assert.deepEqual(formattedConfig.filters, {
  instant: { type: "dateTime" },
  amount: { type: "number" },
});
assert.deepEqual(
  contracts.getAccess(contracts.orpcContract.role.create),
  policies.ROLE_POLICIES.create,
);
assert.deepEqual(
  contracts.getAccess(contracts.orpcContract.role.list),
  policies.ROLE_POLICIES.list,
);
assert.equal(
  schemas.rolePermissionsSchema.safeParse([permissions.PERMISSION.USER.CREATE]).success,
  false,
);
assert.deepEqual(
  schemas.setUserRolesInputSchema.parse({
    userId,
    roleIds: [],
    version: contracts.INITIAL_EDIT_VERSION,
  }),
  { userId, roleIds: [], version: 0 },
);
type _RoleMemberScope = Assert<Equal<Inputs["user"]["list"]["roleId"], string | undefined>>;
type _RoleOutput = Assert<Equal<Outputs["role"]["create"], { roleId: string }>>;
type _RoleDeleteOutput = Assert<
  Equal<Outputs["role"]["delete"], { roleId: string; version: number }>
>;
type _SetRolesInput = Assert<
  Equal<Inputs["user"]["setRoles"], { userId: string; roleIds: string[]; version: number }>
>;

assert.equal(contracts.userSearchConfig.input.parse({ roleId: userId }).roleId, userId);
assert.equal(contracts.userSearchConfig.offsetInput.parse({ roleId: userId }).roleId, userId);
assert.equal(
  contracts.userSearchConfig.cursorInput.parse({ pagination: "cursor", roleId: userId }).roleId,
  userId,
);
assert.equal(contracts.userSearchConfig.input.safeParse({ roleId: "invalid" }).success, false);
assert.equal(
  contracts.roleSearchConfig.offsetInput.safeParse({ pagination: "cursor" }).success,
  false,
);
type _MemberOffsetScope = Assert<
  Equal<z.output<typeof contracts.userSearchConfig.offsetInput>["roleId"], string | undefined>
>;
type _MemberCursorScope = Assert<
  Equal<z.output<typeof contracts.userSearchConfig.cursorInput>["roleId"], string | undefined>
>;
type _RolesOffsetMode = Assert<Equal<Inputs["role"]["list"]["pagination"], "offset" | undefined>>;

// Checked mode schemas keep their member scope without accepting positions from another mode.
function checkPackedMemberScope() {
  // @ts-expect-error The member scope is one UUID, not the returned summary array.
  const invalidScope: z.input<typeof contracts.userSearchConfig.input> = { roleId: [] };
  const invalidCursor: z.input<typeof contracts.userSearchConfig.cursorInput> = {
    pagination: "cursor",
    roleId: userId,
    // @ts-expect-error Cursor requests do not accept an offset page.
    page: 1,
  };
  // Explicit undefined remains legal for mode-excluded optional keys (including exactOptionalPropertyTypes).
  const offsetWithUndefinedCursor: z.input<typeof contracts.roleSearchConfig.offsetInput> = {
    after: undefined,
    before: undefined,
  };
  const cursorWithUndefinedPage: z.input<typeof contracts.emailMessageSearchConfig.cursorInput> = {
    pagination: "cursor",
    page: undefined,
  };
  // @ts-expect-error The Role procedure is offset-only.
  const invalidRoleMode: Inputs["role"]["list"] = { pagination: "cursor" };
  void invalidScope;
  void invalidCursor;
  void offsetWithUndefinedCursor;
  void cursorWithUndefinedPage;
  void invalidRoleMode;
}
void checkPackedMemberScope;

// Emitted schema boundaries retain their concrete ZodObject / ZodPipe subclasses and shapes.
const extendedOffsetInput = contracts.roleSearchConfig.offsetInput.extend({
  extra: z.string().optional(),
});
assert.equal(extendedOffsetInput.parse({ extra: "ok" }).extra, "ok");
assert.equal(
  contracts.emailMessageSearchConfig.cursorInput.out.shape.pagination.parse("cursor"),
  "cursor",
);
const filterTreeSchema = contracts.createFilterTreeSchema(contracts.userSearchConfig.filters);
const filterRuleElement: z.ZodTransform = filterTreeSchema.shape.rules.element;
assert.equal(typeof filterRuleElement.def.transform, "function");
const extendedFilterTree = filterTreeSchema.safeExtend({ extra: z.string().optional() });
assert.equal(
  extendedFilterTree.parse({
    combinator: "and",
    rules: [{ field: "name", operator: "=", value: "Alice" }],
    extra: "ok",
  }).extra,
  "ok",
);
const unauthorizedData = errors.base["~orpc"].errorMap.UNAUTHORIZED.data;
assert.equal(
  unauthorizedData.shape.tenon.safeParse(
    exceptions.toPublicError(
      new exceptions.TenonBusinessException(exceptions.TENON_ERRORS.PASSWORD_REUSED),
      "packed-error-shape",
    ),
  ).success,
  true,
);

assert.deepEqual(schemas.roleNameMapSchema.parse({ en: " Editor " }), { en: "Editor" });
assert.deepEqual(schemas.roleNamePatchSchema.parse({ "zh-CN": null }), { "zh-CN": null });
assert.deepEqual(contracts.roleSearchConfig.keywordFields, ["key", "name"]);
assert.throws(
  () =>
    Reflect.apply(contracts.createSearchConfig, undefined, [
      {
        item: z.object({
          id: z.uuid(),
          key: z.string(),
          name: z.object({ en: z.string() }).catchall(z.number()),
        }),
        fields: {
          key: { valueType: "text", sort: true },
          name: { valueType: "text", keyword: "localizedText" },
        },
        defaultSort: "key",
      },
    ]),
  /Invalid localized-text keyword field: name/,
);
type _RoleNameInput = Assert<
  Equal<Inputs["role"]["create"]["name"], { en: string; "zh-CN"?: string }>
>;
type _RoleNamePatch = Assert<
  Equal<Inputs["role"]["update"]["name"], { en?: string; "zh-CN"?: string | null }>
>;
type _RoleNameOutput = Assert<
  Equal<Outputs["role"]["list"]["items"][number]["name"], { en: string; "zh-CN"?: string }>
>;
type _RoleKeywordKeys = Assert<
  Equal<(typeof contracts.roleSearchConfig.keywordFields)[number], "key" | "name">
>;
function checkPackedLocalizedFields() {
  const item = z.object({
    id: z.uuid(),
    key: z.string(),
    name: schemas.localizedTextSchema,
    nested: z.object({ en: z.string(), child: z.number() }),
  });
  const config = contracts.createSearchConfig({
    item,
    fields: {
      key: { valueType: "text", sort: true },
      name: { valueType: "text", keyword: "localizedText" },
    },
    defaultSort: "key",
  });
  type _PackedKeyword = Assert<Equal<(typeof config.keywordFields)[number], "name">>;
  type _PackedSort = Assert<Equal<(typeof config.sort)[number], "key">>;
  const invalid: SearchFields<typeof item> = {
    // @ts-expect-error Flat multilingual maps cannot enable scalar sorting.
    name: { valueType: "text", keyword: "localizedText", sort: true },
    // @ts-expect-error Nested/numeric maps cannot enable localized keywords.
    nested: { valueType: "text", keyword: "localizedText" },
  };
  void invalid;
}
void checkPackedLocalizedFields;

// The operation log pages by cursor only and keeps its target scope beside the searchable fields.
const auditTargetId = "019a17e4-3c4b-7000-8000-000000000011";
assert.deepEqual(policies.AUDIT_LOG_POLICIES.list, {
  authorization: permissions.PERMISSION.AUDIT_LOG.READ,
});
assert.equal(contracts.auditLogSearchConfig.cursorInput.safeParse({}).success, false);
assert.equal(
  contracts.auditLogSearchConfig.cursorInput.parse({
    pagination: "cursor",
    targetId: auditTargetId,
  }).targetId,
  auditTargetId,
);
assert.deepEqual(contracts.auditLogSearchConfig.filters.actorId, {
  type: "reference",
  nullable: true,
});
assert.deepEqual(contracts.auditLogSearchConfig.keywordFields, ["actorName", "actorEmail"]);
assert.equal(schemas.auditDetailsSchema.safeParse({ legacy: true }).success, false);
assert.equal(
  schemas.auditDetailsSchema.safeParse({ changes: { nameEn: { from: null, to: "Editor" } } })
    .success,
  true,
);
assert.equal(schemas.AUDIT_ACTIONS.length, 31);
type _AuditListMode = Assert<Equal<Inputs["auditLog"]["list"]["pagination"], "cursor">>;
type _AuditTargetScope = Assert<Equal<Inputs["auditLog"]["list"]["targetId"], string | undefined>>;
type _AuditListItems = Assert<Equal<Outputs["auditLog"]["list"]["items"][number], AuditLog>>;
type _AuditListEndCursor = Assert<
  Equal<Outputs["auditLog"]["list"]["pagination"]["endCursor"], string | null>
>;
type _AuditListAction = Assert<Equal<AuditLog["action"], AuditAction>>;
type _AuditListSort = Assert<
  Equal<Inputs["auditLog"]["list"]["sort"], "occurredAt" | "-occurredAt" | undefined>
>;
type _AuditPolicyKey = Assert<
  Equal<typeof policies.AUDIT_LOG_POLICIES.list.authorization, "auditLog.read">
>;
// The checked cursor schema rejects offset positions at compile time as well.
function checkPackedAuditLogMode() {
  // @ts-expect-error The operation log is cursor-only.
  const offsetRequest: Inputs["auditLog"]["list"] = { page: 1 };
  void offsetRequest;
}
void checkPackedAuditLogMode;

// The email delivery log pages by cursor only, behind its own permission.
assert.deepEqual(policies.EMAIL_POLICIES.listMessages, {
  authorization: permissions.PERMISSION.EMAIL.READ,
});
assert.equal(contracts.emailMessageSearchConfig.cursorInput.safeParse({}).success, false);
assert.deepEqual(contracts.emailMessageSearchConfig.keywordFields, ["recipient"]);
type _EmailListMode = Assert<Equal<Inputs["email"]["listMessages"]["pagination"], "cursor">>;
type _EmailListItems = Assert<
  Equal<Outputs["email"]["listMessages"]["items"][number], EmailMessage>
>;
type _EmailPolicyKey = Assert<
  Equal<typeof policies.EMAIL_POLICIES.listMessages.authorization, "email.read">
>;

assert.equal(contracts.AUDIT_ACTIONS.at(-1), "role.undoDelete");
assert.equal(schemas.SECURITY_ACTIVITY_ACTIONS.includes("user.addAuthenticator"), true);
assert.equal(schemas.SECURITY_ACTIVITY_ACTIONS.includes("user.addPasskey"), true);
assert.deepEqual(schemas.updateProfileInputSchema.parse({ name: " Member " }), { name: "Member" });
type _ProfileInput = Assert<Equal<Inputs["account"]["updateProfile"], { name: string }>>;
type _ProfileOutput = Assert<Equal<Outputs["account"]["updateProfile"], Outputs["account"]["me"]>>;
type _SessionsOutput = Assert<
  Equal<
    Outputs["account"]["listSessions"],
    {
      items: {
        id: string;
        ipAddress: string | null;
        userAgent: string | null;
        createdAt: string;
        lastActiveAt: string;
        isCurrent: boolean;
      }[];
    }
  >
>;

assert.deepEqual(policies.ACCOUNT_POLICIES.listSecurityActivity, { authorization: "none" });
assert.deepEqual(schemas.listSecurityActivityInputSchema.parse({}), {});
assert.equal(
  schemas.listSecurityActivityInputSchema.safeParse({ userId: auditTargetId }).success,
  false,
);
assert.equal(schemas.auditDetailsSchema.safeParse({ revokedSessionCount: 0 }).success, true);
type _ActivityInput = Assert<Equal<Inputs["account"]["listSecurityActivity"], { after?: string }>>;
type _NullableActor = Assert<Equal<AuditLog["actorId"], string | null>>;
type _ActivityItem = Assert<
  Equal<
    Outputs["account"]["listSecurityActivity"]["items"][number],
    z.output<typeof schemas.securityActivitySchema>
  >
>;

assert.deepEqual(
  schemas.getTwoFactorStatusOutputSchema.parse({
    twoFactorEnabled: true,
    hasAuthenticator: false,
    backupCodesRemaining: 10,
  }),
  { twoFactorEnabled: true, hasAuthenticator: false, backupCodesRemaining: 10 },
);
type _TwoFactorStatus = Assert<
  Equal<
    Outputs["account"]["getTwoFactorStatus"],
    { twoFactorEnabled: boolean; hasAuthenticator: boolean; backupCodesRemaining: number }
  >
>;
type _UserTwoFactor = Assert<Equal<User["twoFactorEnabled"], boolean>>;
assert.equal(schemas.passkeyNameSchema.parse("  Safari · iOS  "), "Safari · iOS");
assert.equal(schemas.passkeyNameSchema.safeParse("a".repeat(65)).success, false);
type _PasskeyRow = Assert<
  Equal<
    Outputs["account"]["listPasskeys"]["items"][number],
    { id: string; name: string | null; createdAt: string }
  >
>;
type _RemovedPasskey = Assert<Equal<Outputs["account"]["removePasskey"], { passkeyId: string }>>;
type _EmailCodeCapability = Assert<
  Equal<Outputs["account"]["getSignInOptions"]["canUseEmailCode"], boolean>
>;

const packedResetEmail = email.renderEmail("auth.password-reset", {
  locale: "en",
  assetBaseUrl: "https://assets.example.test",
  url: "https://admin.example.test/reset?token=packed",
});
assert.equal(typeof packedResetEmail.subject, "string");
assert.match(packedResetEmail.html, /token=packed/);
assert.match(packedResetEmail.text, /token=packed/);
assert.deepEqual(Object.keys(email.emailTemplates).sort(), [
  "auth.password-reset",
  "auth.two-factor-code",
  "email.test",
  "user.password-reset",
  "user.welcome",
]);
type _EmailTemplateKeys = Assert<
  Equal<
    CurrentEmailTemplateKey,
    | "auth.password-reset"
    | "auth.two-factor-code"
    | "email.test"
    | "user.password-reset"
    | "user.welcome"
  >
>;

// Packed declarations keep variables specific to the selected template key.
function checkPackedEmailVariables() {
  email.renderEmail("auth.two-factor-code", {
    locale: "zh-CN",
    assetBaseUrl: "https://assets.example.test",
    code: "001234",
  });
  email.renderEmail("auth.two-factor-code", {
    locale: "en",
    assetBaseUrl: "https://assets.example.test",
    // @ts-expect-error A code template does not accept link variables.
    url: "https://admin.example.test/reset",
  });
}
void checkPackedEmailVariables;
