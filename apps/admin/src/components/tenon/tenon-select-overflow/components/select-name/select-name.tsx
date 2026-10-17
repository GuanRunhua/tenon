import { useState } from "react";
import { useTranslation } from "react-i18next";

import { Loading } from "#/components/feedback/loading/loading.tsx";
import { Tooltip, TooltipContent, TooltipTrigger } from "#/components/ui/tooltip.tsx";

import type { SelectedName } from "../../types/tenon-select-overflow.types.ts";
import { getSelectValueReference } from "../../utils/select-value.util.ts";

type SelectNameProps<Value> = {
  value: Value;
  name: SelectedName<Value>;
};

// One selected value as tags, "+n" rows and read-only text show it: its label, Quiet Grey text
// while its name loads, or "Name unavailable" beside the value's short reference, so several
// unnamed values stay apart. A string label truncates on one line and shows the full text on
// hover; a rich label renders as given inside a bounded region.
export function SelectName<Value>({ value, name }: SelectNameProps<Value>) {
  const { t } = useTranslation(["common"]);
  const [isTruncated, setIsTruncated] = useState(false);
  if (name.status === "loading") {
    // A read that starts on its own shows its text after Loading's delay, keeping its space; one a
    // Retry press started shows it at once. The field's own live region reports names, and names
    // loading stay silent there, so Loading adds no status.
    const text = t("form.loadingName");
    return (
      <Loading
        silent
        delay={name.isRetried ? 0 : undefined}
        label={text}
        indicator={text}
        className="block min-w-0 truncate"
      />
    );
  }
  if (name.status !== "known") {
    // As the operation log shows a target it cannot name: the text truncates first so the
    // reference stays visible, the dot stays silent and the full value shows on hover.
    return (
      <span className="flex min-w-0 items-center gap-1.5">
        <span className="min-w-0 truncate text-muted-foreground">{t("form.nameUnavailable")}</span>
        <span aria-hidden="true" className="shrink-0 text-muted-foreground">
          ·
        </span>
        <span className="shrink-0 font-mono text-xs" title={String(value)}>
          {getSelectValueReference(value)}
        </span>
      </span>
    );
  }
  const { label } = name.option;
  if (typeof label !== "string") {
    return <span className="min-w-0 overflow-hidden">{label}</span>;
  }
  return (
    <Tooltip disabled={!isTruncated}>
      <TooltipTrigger
        render={<span />}
        delay={0}
        className="min-w-0 truncate"
        // Only text that the tag actually cuts off needs the full-label preview.
        onPointerEnter={(event) =>
          setIsTruncated(event.currentTarget.scrollWidth > event.currentTarget.clientWidth)
        }
      >
        {label}
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}
