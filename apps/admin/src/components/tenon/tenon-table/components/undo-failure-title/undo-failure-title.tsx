import { useTranslation } from "react-i18next";

import { useLocalizedText } from "#/hooks/use-localized-text.ts";
import type { LocalizedText } from "@tenon/contracts/schemas";

type UndoFailureTitleProps = { name: string | LocalizedText; isUnconfirmed: boolean };
// A failed undo names its record (D-914); a locale map resolves on render, so the name follows the
// active language while the toast stays open.
export function UndoFailureTitle({ name, isUnconfirmed }: UndoFailureTitleProps) {
  const { t } = useTranslation(["common"]);
  const localize = useLocalizedText();
  return t(isUnconfirmed ? "feedback.undoUnconfirmed" : "feedback.undoRejected", {
    name: typeof name === "string" ? name : localize(name),
  });
}
