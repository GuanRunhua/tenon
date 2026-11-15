import { Combobox } from "@base-ui/react/combobox";
import { cn } from "cn";
import { useTranslation } from "react-i18next";

import { Loading } from "#/components/feedback/loading/loading.tsx";
import { ComboboxEmpty } from "#/components/ui/combobox.tsx";
import { usePausedReadMessage } from "#/hooks/use-paused-read-message.ts";
import { STATUS_ICONS } from "#/lib/constants/status-icon.constants.ts";

import type { SelectList, SelectListStatus } from "../../types/tenon-form-select.types.ts";

type SelectStatusProps = Pick<SelectList<unknown>, "status" | "hasSearch" | "isRetrying"> & {
  // Above the rows for the first page, or below them for later pages and the end of the list.
  placement: "list-block-start" | "list-block-end";
};

// Statuses whose request failed: a failed first or later page, or a page the source repeated.
const ERROR_STATUSES = new Set<SelectListStatus>(["error", "page-error", "source-error"]);

// The shared menu feedback around Select rows. Above them: text alone while typing pauses, a
// spinner with text during the first request, a failed first page and no-match text. Below them,
// outside the scrolling list: a spinner with text while the next page loads, a failed or repeated
// page, and "That's all" at the end. A failure leads with a warning icon, so loading, failure and
// the end differ without colour; the spinner stops turning under reduced motion. Every status
// starts where option text starts (10px in). Status rows are not options, and the menu's Retry
// row sits in the list; each live region announces changes, and the always-mounted Empty part
// keeps Escape inside the menu while no rows show. Paused reads use immediate text alone.
export function SelectStatus({ status, hasSearch, isRetrying, placement }: SelectStatusProps) {
  const { t } = useTranslation(["common"]);
  const pausedMessage = usePausedReadMessage(status === "paused" || status === "paused-more");
  const isBlockStart = placement === "list-block-start";
  const texts: Partial<Record<SelectListStatus, string>> = isBlockStart
    ? {
        paused: pausedMessage,
        idle: t("form.optionsNotLoaded"),
        waiting: t("form.searching"),
        loading: t(hasSearch ? "form.searching" : "form.loadingOptions"),
        error: t("form.optionsFailed"),
      }
    : {
        "paused-more": pausedMessage,
        "loading-more": t("form.loadingOptions"),
        "page-error": t("form.optionsFailed"),
        "source-error": t("form.optionsFailed"),
        end: t("form.endOfOptions"),
        truncated: t("form.optionsTruncated"),
      };
  const text = status === null ? undefined : texts[status];
  const isRequest = status === (isBlockStart ? "loading" : "loading-more");
  const isError = text !== undefined && status !== null && ERROR_STATUSES.has(status);
  // A request that starts on its own, the unsearched first page or a later page, reveals after
  // Loading's delay while its row keeps its height; a typed search and a Retry press show progress
  // at once. The menu's live region announces it, so Loading stays silent.
  const isImmediate = isRetrying || (isBlockStart && hasSearch);
  return (
    <>
      <Combobox.Status
        className={cn(
          "flex items-center gap-2 px-2.5 py-1.5 text-sm text-muted-foreground empty:hidden",
          !isBlockStart && "border-t",
        )}
      >
        {isRequest ? (
          <Loading silent label={text} delay={isImmediate ? 0 : undefined} />
        ) : (
          <>
            {isError && <STATUS_ICONS.error.line aria-hidden="true" className="size-4 shrink-0" />}
            {text}
          </>
        )}
      </Combobox.Status>
      {isBlockStart && (
        <ComboboxEmpty
          className={cn("justify-start px-2.5 text-start", status !== "empty" && "py-0")}
        >
          {status === "empty" ? t("form.noMatchingOptions") : null}
        </ComboboxEmpty>
      )}
    </>
  );
}
