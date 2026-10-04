import { useTranslation } from "react-i18next";

// Toast actions outlive the initiating render, so their visible label subscribes to language changes.
export function ReloadLabel() {
  const { t } = useTranslation(["common"]);
  return t("navigation.reload");
}
