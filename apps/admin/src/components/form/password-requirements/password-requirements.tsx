import { RiCheckboxBlankCircleLine } from "@remixicon/react";
import { useTranslation } from "react-i18next";

import { STATUS_ICONS } from "#/lib/constants/status-icon.constants.ts";
import { cn } from "#/lib/utils/class-names.util.ts";
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from "@tenon/contracts/schemas";

type PasswordRequirementsProps = { password: string; isPasswordSetup?: boolean };

export function PasswordRequirements({ password, isPasswordSetup }: PasswordRequirementsProps) {
  const { t } = useTranslation();
  const requirements = [
    {
      key: "min",
      label: t("passwordRules.minLength", { min: PASSWORD_MIN_LENGTH }),
      isMet: password.length >= PASSWORD_MIN_LENGTH,
    },
    {
      key: "max",
      label: t("passwordRules.maxLength", { max: PASSWORD_MAX_LENGTH }),
      isMet: password.length <= PASSWORD_MAX_LENGTH,
    },
  ];
  return (
    <ul className="grid gap-1">
      {requirements.map(({ key, label, isMet }) => (
        <li
          key={key}
          className={cn(
            "flex items-center gap-2",
            isMet ? "text-foreground" : "text-muted-foreground",
          )}
        >
          {isMet ? (
            <STATUS_ICONS.success.filled
              aria-hidden="true"
              className="size-4 shrink-0 text-tn-success-fg"
            />
          ) : (
            <RiCheckboxBlankCircleLine aria-hidden="true" className="size-4 shrink-0" />
          )}
          {label}
          <span className="sr-only">{t(isMet ? "passwordRules.met" : "passwordRules.notMet")}</span>
        </li>
      ))}
      {isPasswordSetup && (
        // Only the server knows the initial password, so this rule has no live check.
        <li className="flex items-center gap-2 text-muted-foreground">
          <STATUS_ICONS.info.line aria-hidden="true" className="size-4 shrink-0" />
          {t("passwordRules.notInitialPassword")}
        </li>
      )}
    </ul>
  );
}
