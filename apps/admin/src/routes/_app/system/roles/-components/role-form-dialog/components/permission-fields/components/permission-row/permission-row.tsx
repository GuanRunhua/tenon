import { RiLockLine } from "@remixicon/react";
import { useId } from "react";
import { useTranslation } from "react-i18next";

import { Checkbox } from "#/components/ui/checkbox.tsx";
import type { Permission } from "@tenon/contracts/permissions";

type PermissionRowProps = {
  permission: Permission;
  isChecked: boolean;
  isLocked: boolean;
  onCheckedChange: (checked: boolean) => void;
};
// Keep each catalog row's explanation and required-read reason associated with its control.
export function PermissionRow({
  permission,
  isChecked,
  isLocked,
  onCheckedChange,
}: PermissionRowProps) {
  const { t } = useTranslation(["role", "common"]);
  const descriptionId = useId();
  const controlId = useId();
  const labelId = useId();
  return (
    <label
      htmlFor={controlId}
      data-permission-key={permission}
      className="flex min-h-16 cursor-pointer items-start gap-3 border-b px-4 py-3 last:border-b-0 hover:bg-muted/40"
    >
      <Checkbox
        id={controlId}
        className="mt-1"
        aria-label={t(`common:permissions.${permission}`)}
        aria-labelledby={labelId}
        aria-describedby={descriptionId}
        checked={isChecked}
        disabled={isLocked}
        onCheckedChange={onCheckedChange}
      />
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-sm font-medium">
          <span id={labelId}>{t(`common:permissions.${permission}`)}</span>
          <code className="text-xs font-normal text-muted-foreground">{permission}</code>
        </span>
        <span
          id={descriptionId}
          className="mt-1 block text-xs leading-relaxed text-muted-foreground"
        >
          {t(`permissionDescriptions.${permission}`)}
          {isLocked && (
            <span className="mt-1 flex items-center gap-1 text-primary">
              <RiLockLine className="size-3" aria-hidden="true" />
              {t("permissionEditor.readRequired")}
            </span>
          )}
        </span>
      </span>
    </label>
  );
}
