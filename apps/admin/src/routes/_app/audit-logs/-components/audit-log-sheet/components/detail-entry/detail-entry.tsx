import type { ReactNode } from "react";

import { cn } from "#/lib/utils/class-names.util.ts";

type DetailEntryProps = { label: string; isRaw?: boolean; children: ReactNode };

// One row of the Sheet's lists, which share a 7rem label column; on a Sheet narrower than 26.25rem
// the label stacks above its value. Raw field names keep their recorded spelling in code type.
export function DetailEntry({ label, isRaw = false, children }: DetailEntryProps) {
  return (
    <div
      className={cn(
        "grid gap-0.5 border-t py-2 first:border-t-0",
        "@min-[26.25rem]/audit-log-sheet:grid-cols-[7rem_minmax(0,1fr)] @min-[26.25rem]/audit-log-sheet:items-baseline @min-[26.25rem]/audit-log-sheet:gap-3",
      )}
    >
      <dt className={cn("text-[0.8125rem] text-muted-foreground", isRaw && "font-mono break-all")}>
        {label}
      </dt>
      <dd className="m-0 min-w-0">{children}</dd>
    </div>
  );
}
