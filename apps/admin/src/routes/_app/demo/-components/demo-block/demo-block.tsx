import { cn } from "cn";
import { useId } from "react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { DemoSheet } from "#/routes/_app/demo/-components/demo-sheet/demo-sheet.tsx";

type DemoBlockProps = {
  title: string;
  description?: ReactNode;
  tools?: ReactNode;
  settings?: ReactNode;
  className?: string;
  children: ReactNode;
};

// Keep immediate actions beside the example and defer configuration to the shared sheet.
export function DemoBlock({
  title,
  description,
  tools,
  settings,
  className,
  children,
}: DemoBlockProps) {
  const { t } = useTranslation(["demo"]);
  const id = useId();
  return (
    <section
      aria-labelledby={id}
      className={cn("min-w-0 rounded-xl border bg-card p-5 sm:p-6", className)}
    >
      <h2 id={id} className="text-lg font-semibold">
        {title}
      </h2>
      {description !== undefined && (
        // 65ch of 14px Geist runs past 90 characters; 32rem keeps about 70.
        <p className="mt-1 max-w-lg text-sm text-muted-foreground">{description}</p>
      )}
      {(tools !== undefined || settings !== undefined) && (
        <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2">
          {tools}
          {settings !== undefined && (
            <DemoSheet title={t("formDemo.options")}>{settings}</DemoSheet>
          )}
        </div>
      )}
      <div className="mt-5">{children}</div>
    </section>
  );
}
