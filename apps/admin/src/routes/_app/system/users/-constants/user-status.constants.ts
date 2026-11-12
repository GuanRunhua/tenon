import { RiTimeLine, RiUserForbidLine } from "@remixicon/react";

import type { EnumOptions } from "#/components/tenon/tenon-value/types/tenon-value.types.ts";
import type { UserStatus } from "@tenon/contracts";
import { USER_STATUS } from "@tenon/contracts/schemas";

export const USER_STATUS_OPTIONS = {
  [USER_STATUS.ACTIVE]: { label: "user:status.active", icon: undefined },
  [USER_STATUS.PASSWORD_SETUP_REQUIRED]: {
    label: "user:status.password-setup-required",
    icon: RiTimeLine,
  },
  [USER_STATUS.DISABLED]: { label: "user:status.disabled", icon: RiUserForbidLine, tone: "danger" },
  [USER_STATUS.DELETED]: { label: "user:status.deleted", icon: undefined },
} as const satisfies EnumOptions<UserStatus>;
