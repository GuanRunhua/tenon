import { expect, it } from "vite-plus/test";

import { AUTHORIZATION, PERMISSION, PERMISSIONS } from "@tenon/contracts/permissions";
import type { Permission } from "@tenon/contracts/permissions";
import { USER_STATUS } from "@tenon/contracts/schemas";
import { TENON_ERRORS } from "@tenon/exceptions";

import { ACCESS_ALLOWED, checkAccess } from "./access.util.ts";
import type { AccessDecision } from "./access.util.ts";

const STATES = [
  null,
  USER_STATUS.DELETED,
  USER_STATUS.DISABLED,
  USER_STATUS.PASSWORD_SETUP_REQUIRED,
  USER_STATUS.ACTIVE,
] as const;
const DENIED_PERMISSION = [
  TENON_ERRORS.UNAUTHORIZED.code,
  TENON_ERRORS.UNAUTHORIZED.code,
  TENON_ERRORS.ACCOUNT_DISABLED.code,
  TENON_ERRORS.PASSWORD_SETUP_REQUIRED.code,
  TENON_ERRORS.FORBIDDEN.code,
] as const;
const GRANTED_PERMISSION = [...DENIED_PERMISSION.slice(0, 4), ACCESS_ALLOWED];

// Columns follow STATES; invalid metadata retains account-state error precedence.
const TABLE: [unknown, readonly AccessDecision[]][] = [
  [{ public: true }, STATES.map(() => ACCESS_ALLOWED)],
  [
    { authorization: AUTHORIZATION.NONE, allowPendingPasswordSetup: true },
    [
      TENON_ERRORS.UNAUTHORIZED.code,
      TENON_ERRORS.UNAUTHORIZED.code,
      TENON_ERRORS.ACCOUNT_DISABLED.code,
      ACCESS_ALLOWED,
      ACCESS_ALLOWED,
    ],
  ],
  [{ authorization: AUTHORIZATION.NONE }, GRANTED_PERMISSION],
  [undefined, DENIED_PERMISSION],
];

it("retains every account-state decision with both empty and full permission grants", () => {
  expect(TABLE).toHaveLength(4);
  expect(STATES).toHaveLength(5);
  const grantSets = [[], PERMISSIONS];
  expect(grantSets).toHaveLength(2);
  let count = 0;
  for (const permissions of grantSets) {
    for (const [policy, decisions] of TABLE) {
      expect(decisions).toHaveLength(STATES.length);
      STATES.forEach((state, index) => {
        expect(checkAccess(policy, { state, permissions, isSuperAdmin: false })).toBe(
          decisions[index],
        );
        count += 1;
      });
    }
  }
  expect(count).toBe(40);
});

it("checks all seven permission keys after account state, with matching, missing and different grants", () => {
  expect(PERMISSIONS).toHaveLength(7);
  let count = 0;
  for (const authorization of PERMISSIONS) {
    const cases: { permissions: readonly Permission[]; decisions: readonly AccessDecision[] }[] = [
      { permissions: [], decisions: DENIED_PERMISSION },
      { permissions: [authorization], decisions: GRANTED_PERMISSION },
      {
        permissions: [
          authorization === PERMISSION.USER.READ ? PERMISSION.USER.CREATE : PERMISSION.USER.READ,
        ],
        decisions: DENIED_PERMISSION,
      },
    ];
    expect(cases).toHaveLength(3);
    for (const { permissions, decisions } of cases) {
      STATES.forEach((state, index) => {
        expect(checkAccess({ authorization }, { state, permissions, isSuperAdmin: false })).toBe(
          decisions[index],
        );
        count += 1;
      });
    }
  }
  expect(count).toBe(105);
});

it("denies missing, unknown and malformed policies even to a super administrator", () => {
  const invalid = [
    undefined,
    null,
    "public",
    "signed-in",
    "authenticated",
    AUTHORIZATION.SUPER_ADMIN,
    PERMISSION.USER.READ,
    {},
    { public: false },
    { public: "true" },
    { authorization: "user.unknown" },
    { authorization: "manage.all" },
    { authorization: "" },
    { authorization: null },
    { authorization: AUTHORIZATION.NONE, allowPendingPasswordSetup: "true" },
    { authorization: AUTHORIZATION.NONE, unknown: true },
    { allowPendingPasswordSetup: true },
    { public: true, authorization: AUTHORIZATION.NONE },
    { public: true, authorization: undefined },
    { public: true, allowPendingPasswordSetup: true },
    { public: true, allowPendingPasswordSetup: undefined },
  ];
  expect(invalid).toHaveLength(21);
  for (const policy of invalid) {
    expect(
      STATES.map((state) =>
        checkAccess(policy, { state, permissions: PERMISSIONS, isSuperAdmin: true }),
      ),
    ).toStrictEqual(DENIED_PERMISSION);
  }
});

it("checks the super-admin flag after account-state precedence rather than a complete grant set", () => {
  for (const isSuperAdmin of [false, true]) {
    expect(
      STATES.map((state) =>
        checkAccess(
          { authorization: AUTHORIZATION.SUPER_ADMIN },
          { state, permissions: PERMISSIONS, isSuperAdmin },
        ),
      ),
    ).toStrictEqual([
      ...DENIED_PERMISSION.slice(0, 4),
      isSuperAdmin ? ACCESS_ALLOWED : TENON_ERRORS.FORBIDDEN.code,
    ]);
  }
});

it("a setup exception does not bypass authorization or disabled/deleted state", () => {
  const policy = {
    authorization: PERMISSION.USER.CREATE,
    allowPendingPasswordSetup: true,
  };
  const actor = {
    state: USER_STATUS.PASSWORD_SETUP_REQUIRED,
    permissions: [],
    isSuperAdmin: false,
  };
  expect(checkAccess(policy, actor)).toBe(TENON_ERRORS.FORBIDDEN.code);
  expect(checkAccess(policy, { ...actor, permissions: [PERMISSION.USER.CREATE] })).toBe(
    ACCESS_ALLOWED,
  );
  expect(checkAccess(policy, { ...actor, state: USER_STATUS.DISABLED })).toBe(
    TENON_ERRORS.ACCOUNT_DISABLED.code,
  );
  expect(checkAccess(policy, { ...actor, state: USER_STATUS.DELETED })).toBe(
    TENON_ERRORS.UNAUTHORIZED.code,
  );
});
