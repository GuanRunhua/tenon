import { RiAlertLine, RiErrorWarningLine, RiInformationLine } from "@remixicon/react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { ErrorReference } from "#/components/errors/error-reference/error-reference.tsx";
import { Button } from "#/components/ui/button.tsx";
import { cn } from "#/lib/utils/class-names.util.ts";
import { getErrorMessage, isUnconfirmedWrite } from "#/lib/utils/error-message.util.ts";

type FormMessageProps = {
  tone: "error" | "warning" | "info";
  children?: ReactNode;
  error?: unknown;
  recovery?: ReactNode;
  message?: ReactNode;
  className?: string;
  // Lets a workflow move focus to the shown message box itself.
  tabIndex?: number;
};

// The tone lives in the tint and the icon; the text stays Ink.
const TONES = {
  error: { box: "bg-destructive/8", icon: "text-destructive", Icon: RiErrorWarningLine },
  warning: { box: "bg-warning/8", icon: "text-warning", Icon: RiAlertLine },
  info: { box: "bg-info-soft", icon: "text-info", Icon: RiInformationLine },
} satisfies Record<FormMessageProps["tone"], { box: string; icon: string; Icon: unknown }>;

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
  const { box, icon, Icon } = TONES[tone];
  return (
    <div aria-live="polite" aria-atomic="true">
      {content && (
        <p
          tabIndex={tabIndex}
          className={cn(
            "mb-5 flex gap-2.5 rounded-lg px-3 py-2.5 text-sm text-foreground",
            box,
            className,
          )}
        >
          <Icon aria-hidden="true" className={cn("mt-px size-4 shrink-0", icon)} />
          <span>
            {content}
            {error ? <ErrorReference error={error} /> : null}
            {isUnconfirmedWrite(error) &&
              (recovery ?? (
                <Button
                  type="button"
                  variant="link"
                  className="mt-2 h-auto p-0"
                  onClick={() => window.location.reload()}
                >
                  {t("navigation.reload")}
                </Button>
              ))}
          </span>
        </p>
      )}
    </div>
  );
}
