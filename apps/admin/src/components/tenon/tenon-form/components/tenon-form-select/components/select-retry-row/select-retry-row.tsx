import { RiRefreshLine } from "@remixicon/react";
import type { ComponentProps } from "react";
import { useTranslation } from "react-i18next";

import { ComboboxItem } from "#/components/ui/combobox.tsx";

import { SELECT_RETRY_ROW } from "../../constants/tenon-form-select.constants.ts";

// The menu's Retry for a failed page: the last list row, which arrow keys reach like an option and
// Enter or a click presses. The Select intercepts its value, so pressing it never selects, adds a
// tag, closes the menu or writes the field; the failure text stays in the menu's live region. Like
// an option row it is 36px tall, 44px on coarse pointers. A virtual list passes the row's index,
// measuring ref and position.
export function SelectRetryRow(
  props: Omit<ComponentProps<typeof ComboboxItem>, "value" | "children">,
) {
  const { t } = useTranslation(["common"]);
  return (
    <ComboboxItem {...props} value={SELECT_RETRY_ROW} className="min-h-9">
      <RiRefreshLine aria-hidden="true" />
      {t("form.retry")}
    </ComboboxItem>
  );
}
