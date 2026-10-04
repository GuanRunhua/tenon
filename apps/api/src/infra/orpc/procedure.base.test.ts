import { expect, it } from "vite-plus/test";

import type { AccountState } from "#/infra/auth/utils/account-state.util.ts";
import type { Access } from "@tenon/contracts/permissions";

import { decideAccess } from "./procedure.base.ts";
import type { AccessDecision } from "./procedure.base.ts";

const STATES = [null, "deleted", "disabled", "password-setup-required", "active"] as const;

// Columns follow STATES; undefined is a missing access declaration.
const TABLE: [Access | undefined, AccessDecision[]][] = [
  ["public", ["allow", "allow", "allow", "allow", "allow"]],
  ["signed-in", ["UNAUTHORIZED", "UNAUTHORIZED", "ACCOUNT_DISABLED", "allow", "allow"]],
  [
    "authenticated",
    ["UNAUTHORIZED", "UNAUTHORIZED", "ACCOUNT_DISABLED", "PASSWORD_SETUP_REQUIRED", "allow"],
  ],
  [
    undefined,
    ["UNAUTHORIZED", "UNAUTHORIZED", "ACCOUNT_DISABLED", "PASSWORD_SETUP_REQUIRED", "FORBIDDEN"],
  ],
];

it("decides every access level against every account state", () => {
  expect(TABLE).toHaveLength(4);
  for (const [access, decisions] of TABLE) {
    expect(decisions).toHaveLength(STATES.length);
    STATES.forEach((state: AccountState | null, index) => {
      expect({ access, state, decision: decideAccess(access, state) }).toStrictEqual({
        access,
        state,
        decision: decisions[index],
      });
    });
  }
});
