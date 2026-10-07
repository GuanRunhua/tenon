import { RiTimeLine, RiUserForbidLine } from "@remixicon/react";

import type { EnumOptions } from "#/routes/_app/-components/tenon-table/tenon-table.tsx";
import type { UserStatus } from "@tenon/contracts";

export const USER_STATUS_OPTIONS = {
  active: { label: "user:status.active", icon: undefined },
  "password-setup-required": { label: "user:status.password-setup-required", icon: RiTimeLine },
  disabled: { label: "user:status.disabled", icon: RiUserForbidLine, tone: "danger" },
  deleted: { label: "user:status.deleted", icon: undefined },
} as const satisfies EnumOptions<UserStatus>;
