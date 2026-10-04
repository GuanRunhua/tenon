import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { Button } from "#/components/ui/button.tsx";

type CompletedActionProps = {
  isPending: boolean;
  hasFailed: boolean;
  onContinue: () => Promise<void>;
};

// Once a write succeeds, recovery can repeat only the page transition, never the original mutation.
export function CompletedAction({ isPending, hasFailed, onContinue }: CompletedActionProps) {
  const { t } = useTranslation(["common"]);
  const [isContinuing, setIsContinuing] = useState(false);
  const [hasRecoveryFailed, setHasRecoveryFailed] = useState(false);
  const continueButton = useRef<HTMLButtonElement>(null);
  const isDisabled = isPending || isContinuing;
  // The form and its focused submit button are gone; move keyboard focus to the recovery action as
  // soon as it can act.
  useEffect(() => {
    if (!isDisabled) {
      continueButton.current?.focus();
    }
  }, [isDisabled]);
  // A failed transition leaves the acknowledgement visible and the same recovery action available.
  async function continueToPage() {
    setIsContinuing(true);
    setHasRecoveryFailed(false);
    try {
      await onContinue();
    } catch {
      setHasRecoveryFailed(true);
    } finally {
      setIsContinuing(false);
    }
  }
  return (
    <div className="space-y-4">
      <output className="block">
        {t(
          hasFailed || hasRecoveryFailed
            ? "errors.completionFailed"
            : "navigation.operationCompleted",
        )}
      </output>
      <Button
        ref={continueButton}
        type="button"
        className="w-full"
        disabled={isDisabled}
        onClick={() => void continueToPage()}
      >
        {t("navigation.continue")}
      </Button>
    </div>
  );
}
