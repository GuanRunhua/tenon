import { expectTypeOf, it } from "vite-plus/test";

import type { RoleTarget } from "@tenon/contracts";

import type {
  RoleAuditChanges,
  RoleAuditOperationMetadata,
  RoleAuditedOperationResult,
} from "./role-audit.types.ts";
it("limits role history to metadata, permission changes and actual member identifiers", () => {
  expectTypeOf<keyof RoleAuditChanges>().toEqualTypeOf<
    "key" | "name.en" | "name.zh-CN" | "permissions" | "deleted"
  >();
  expectTypeOf<NonNullable<RoleAuditedOperationResult<RoleTarget>["details"]>>().toEqualTypeOf<{
    addedUserIds?: string[];
    removedUserIds?: string[];
    undoneAuditId?: string;
  }>();
  expectTypeOf<NonNullable<RoleAuditOperationMetadata["failureDetails"]>>().toEqualTypeOf<{
    key: string;
  }>();
  expectTypeOf<
    Extract<keyof RoleAuditChanges, "password" | "hash" | "token" | "unknown">
  >().toBeNever();
});
