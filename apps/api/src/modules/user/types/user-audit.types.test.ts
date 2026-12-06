import { expectTypeOf, it } from "vite-plus/test";

import type { UserTarget } from "@tenon/contracts";

import type {
  UserAuditChanges,
  UserAuditOperationMetadata,
  UserAuditedOperationResult,
} from "./user-audit.types.ts";

type UserResult = UserAuditedOperationResult<UserTarget>;
type SuccessDetails = NonNullable<UserResult["details"]>;
type FailureDetails = NonNullable<UserAuditOperationMetadata["failureDetails"]>;
type ForbiddenKeys = "password" | "passwordHash" | "hash" | "token" | "unknown";

it("limits user changes to the six approved fields and their scalar types", () => {
  expectTypeOf<UserResult["changes"]>().toEqualTypeOf<UserAuditChanges>();
  expectTypeOf<keyof UserAuditChanges>().toEqualTypeOf<
    "name" | "email" | "disabled" | "deleted" | "passwordSetupRequired" | "roles"
  >();
  expectTypeOf<UserAuditChanges["name" | "email"]>().toEqualTypeOf<
    { from: string | null; to: string } | undefined
  >();
  expectTypeOf<UserAuditChanges["disabled" | "deleted" | "passwordSetupRequired"]>().toEqualTypeOf<
    { from: boolean | null; to: boolean } | undefined
  >();
  expectTypeOf<UserAuditChanges["roles"]>().toEqualTypeOf<
    { from: string[] | null; to: string[] } | undefined
  >();
  expectTypeOf<Extract<keyof UserAuditChanges, ForbiddenKeys>>().toBeNever();
});

it("keeps success and failure details separate and excludes credentials and unknown fields", () => {
  expectTypeOf<SuccessDetails>().toEqualTypeOf<{
    isWelcomeEmailRequested?: boolean;
    isPasswordResetEmailRequested?: boolean;
    isTwoFactorCleared?: boolean;
    removedPasskeyCount?: number;
    revokedSessionCount?: number;
    undoneAuditId?: string;
  }>();
  expectTypeOf<FailureDetails>().toEqualTypeOf<{ email: string }>();
  expectTypeOf<Extract<keyof SuccessDetails, ForbiddenKeys | "email" | "changes">>().toBeNever();
  expectTypeOf<
    Extract<
      keyof FailureDetails,
      ForbiddenKeys | "isWelcomeEmailRequested" | "isPasswordResetEmailRequested" | "changes"
    >
  >().toBeNever();
  expectTypeOf<UserResult["result"]>().toEqualTypeOf<UserTarget>();
});
