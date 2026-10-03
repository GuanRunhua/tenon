import { RiErrorWarningLine, RiInformationLine } from "@remixicon/react";
import type { ReactNode } from "react";

import { cn } from "#/lib/utils/class-names.util.ts";

type FormMessageProps = { tone: "error" | "info"; children?: ReactNode };

// Pages keep this region mounted and change only its content, so screen readers announce each message.
export function FormMessage({ tone, children }: FormMessageProps) {
  const Icon = tone === "error" ? RiErrorWarningLine : RiInformationLine;
  return (
    <div aria-live="polite" aria-atomic="true">
      {children && (
        <p
          className={cn(
            "mb-5 flex gap-2.5 rounded-lg px-3 py-2.5 text-sm text-foreground",
            tone === "error" ? "bg-destructive/8" : "bg-brand/8",
          )}
        >
          <Icon
            aria-hidden="true"
            className={cn(
              "mt-px size-4 shrink-0",
              tone === "error" ? "text-destructive" : "text-brand",
            )}
          />
          <span>{children}</span>
        </p>
      )}
    </div>
  );
}
