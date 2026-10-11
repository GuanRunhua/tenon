import { useTranslation } from "react-i18next";

import { useLocalizedText } from "#/hooks/use-localized-text.ts";
import type { LocalizedText } from "@tenon/contracts/schemas";

type RoleNameFeedbackProps = {
  name: LocalizedText;
  kind: "create" | "update" | "delete" | "restore";
};
// Stored success nodes resolve on render; interpolation keeps business text literal.
export function RoleNameFeedback({ name, kind }: RoleNameFeedbackProps) {
  const { t } = useTranslation("role");
  const localize = useLocalizedText();
  return t(`feedback.${kind}`, { name: localize(name) });
}
