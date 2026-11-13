import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { ErrorReference } from "#/components/errors/error-reference/error-reference.tsx";
import { TenonAlert } from "#/components/tenon/tenon-alert/tenon-alert.tsx";
import { Button } from "#/components/ui/button.tsx";
import { TenonRemoteException } from "@tenon/exceptions";

type ReadErrorAlertProps = {
  error: unknown;
  message: ReactNode;
  onRetry: () => void;
  // Holds Retry while the read it restarts is still running.
  disabled?: boolean;
  className?: string;
};

// A failed read inside content that stays usable: its message, its reference and Try again.
export function ReadErrorAlert({
  error,
  message,
  onRetry,
  disabled,
  className,
}: ReadErrorAlertProps) {
  const { t } = useTranslation(["common"]);
  return (
    <TenonAlert
      status="error"
      role="alert"
      className={className}
      title={message}
      description={
        error instanceof TenonRemoteException ? <ErrorReference error={error} /> : undefined
      }
      actions={
        // Inside a form it takes the form's control height, as SubmitButton does.
        <Button
          type="button"
          variant="outline"
          data-form-action=""
          disabled={disabled}
          onClick={onRetry}
        >
          {t("navigation.retry")}
        </Button>
      }
    />
  );
}
