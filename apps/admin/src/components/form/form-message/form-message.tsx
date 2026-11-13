import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { ErrorReference } from "#/components/errors/error-reference/error-reference.tsx";
import { TenonAlert } from "#/components/tenon/tenon-alert/tenon-alert.tsx";
import { Button } from "#/components/ui/button.tsx";
import { cn } from "#/lib/utils/class-names.util.ts";
import { getErrorMessage, isUnconfirmedWrite } from "#/lib/utils/error-message.util.ts";
import { TenonRemoteException } from "@tenon/exceptions";

type FormMessageProps = {
  tone: "error" | "warning" | "info";
  children?: ReactNode;
  error?: unknown;
  // Replaces the Reload page action of an unconfirmed write; `false` shows none.
  recovery?: ReactNode;
  message?: ReactNode;
  className?: string;
  // Lets a workflow move focus to the shown message box itself.
  tabIndex?: number;
};

// Pages keep this region mounted and change only its content, so screen readers announce each message.
export function FormMessage({
  tone,
  children,
  error,
  recovery,
  message,
  className,
  tabIndex,
}: FormMessageProps) {
  const { t } = useTranslation(["common"]);
  const content = message ?? (error ? getErrorMessage(error, t, "write") : children);
  return (
    <div aria-live="polite" aria-atomic="true">
      {content && (
        <TenonAlert
          status={tone}
          tabIndex={tabIndex}
          className={cn("mb-5", className)}
          title={content}
          description={
            error instanceof TenonRemoteException ? <ErrorReference error={error} /> : undefined
          }
          actions={
            isUnconfirmedWrite(error) && recovery !== false
              ? (recovery ?? (
                  <Button
                    type="button"
                    variant="outline"
                    data-form-action=""
                    onClick={() => window.location.reload()}
                  >
                    {t("navigation.reload")}
                  </Button>
                ))
              : undefined
          }
        />
      )}
    </div>
  );
}
