import { expectTypeOf, it } from "vite-plus/test";

import type { RoleTarget } from "@tenon/contracts";

import type {
  RoleAuditChanges,
  RoleAuditOperationMetadata,
  RoleAuditedOperationResult,
} from "./role-audit.types.ts";
it("limits role history to metadata, permission changes and actual member identifiers", () => {
  expectTypeOf<keyof RoleAuditChanges>().toEqualTypeOf<
    "key" | "nameEn" | "nameZh" | "permissions" | "deleted"
  >();
  expectTypeOf<NonNullable<RoleAuditedOperationResult<RoleTarget>["details"]>>().toEqualTypeOf<{
    addedUserIds?: string[];
    removedUserIds?: string[];
  }>();
  expectTypeOf<NonNullable<RoleAuditOperationMetadata["failureDetails"]>>().toEqualTypeOf<{
    key: string;
  }>();
  expectTypeOf<
    Extract<keyof RoleAuditChanges, "password" | "hash" | "token" | "unknown">
  >().toBeNever();
});
