import {
  RiAlertFill,
  RiAlertLine,
  RiCheckboxCircleFill,
  RiCheckboxCircleLine,
  RiCloseCircleFill,
  RiCloseCircleLine,
  RiInformationFill,
  RiInformationLine,
} from "@remixicon/react";
import type { RemixiconComponentType } from "@remixicon/react";

import type { StatusRole } from "#/lib/theme/theme.constants.ts";

// The one icon per status, in its filled and line forms, so a shape always means the same status
// (D-818): a warning is a triangle and an error a crossed circle wherever they appear.
export const STATUS_ICONS = {
  success: { filled: RiCheckboxCircleFill, line: RiCheckboxCircleLine },
  info: { filled: RiInformationFill, line: RiInformationLine },
  warning: { filled: RiAlertFill, line: RiAlertLine },
  error: { filled: RiCloseCircleFill, line: RiCloseCircleLine },
} as const satisfies Record<StatusRole, Record<"filled" | "line", RemixiconComponentType>>;
