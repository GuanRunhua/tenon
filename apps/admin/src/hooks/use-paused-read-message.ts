import { useTranslation } from "react-i18next";

// Query owns the pause; only displayed previous-condition content needs the longer explanation.
export function usePausedReadMessage(isPaused: boolean, isPlaceholderData = false) {
  const { t } = useTranslation(["common"]);
  if (!isPaused) {
    return undefined;
  }
  return t(isPlaceholderData ? "read.pausedPrevious" : "read.paused");
}
