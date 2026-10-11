import { cn } from "cn";
import type { FlatNamespace } from "i18next";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { Badge } from "#/components/ui/badge.tsx";
import { SearchHighlight } from "#/routes/_app/-components/search-highlight/search-highlight.tsx";
import type { TenonValueType } from "#/routes/_app/-components/tenon-table/tenon-table.tsx";
import {
  formatDateValue,
  formatMoneyValue,
  formatNumberValue,
} from "#/routes/_app/-utils/value-format.util.ts";

type TableValueProps<TData> = {
  value: unknown;
  valueType?:
    | TenonValueType<TData, string>
    | TenonValueType<TData, number>
    | TenonValueType<TData, Date>
    | TenonValueType<TData, boolean>;
  row?: TData;
  empty?: ReactNode;
  highlight?: boolean;
};

const TONE_CLASSES = {
  neutral: undefined,
  positive: "bg-success-soft text-success-strong",
  warning: "bg-warning/10 text-warning-strong dark:bg-warning/20",
  danger: "bg-destructive/10 text-destructive-strong dark:bg-destructive/20",
} as const;

// Structured unreadable values remain readable raw JSON rather than Object's lossy default label.
function getRawText(value: unknown): string {
  if (value instanceof Date) {
    return value.toString();
  }
  if (typeof value === "object" && value !== null) {
    return JSON.stringify(value);
  }
  return String(value);
}

// Custom cells share the same empty and value presentation as the composite's default cells.
export function TableValue<TData>({
  value,
  valueType = "text",
  row,
  empty,
  highlight = false,
}: TableValueProps<TData>) {
  const { t, i18n } = useTranslation<FlatNamespace[]>(["common"]);
  // A visible override keeps its own accessible content and the common empty-value announcement.
  if (value === null || value === undefined || value === "") {
    return (
      <>
        {empty !== undefined ? (
          empty
        ) : (
          <span className="text-muted-foreground" aria-hidden="true">
            —
          </span>
        )}
        <span className="sr-only">{t("common:table.emptyValue")}</span>
      </>
    );
  }
  const text = getRawText(value);
  const type = typeof valueType === "string" ? valueType : valueType.type;
  if (type === "date" || type === "dateTime") {
    const dateType =
      typeof valueType === "object" && (valueType.type === "date" || valueType.type === "dateTime")
        ? valueType
        : type;
    const date = formatDateValue(value, i18n.language, dateType);
    if (date) {
      return (
        <time dateTime={date.dateTime} className="text-muted-foreground tabular-nums">
          {date.text}
        </time>
      );
    }
  }
  if (type === "number") {
    const options =
      typeof valueType === "object" && valueType.type === "number" ? valueType.format : undefined;
    const number = formatNumberValue(value, i18n.language, options);
    if (number !== undefined) {
      return <span className="tabular-nums">{number}</span>;
    }
  }
  if (typeof valueType === "object" && valueType.type === "money") {
    const money = formatMoneyValue(value, i18n.language, valueType, row);
    if (money !== undefined) {
      return <span className="tabular-nums">{money}</span>;
    }
  }
  if (typeof valueType === "object" && valueType.type === "enum") {
    // Runtime values can name Object prototypes; only declared entries provide presentation.
    const option = Object.hasOwn(valueType.options, text) ? valueType.options[text] : undefined;
    const Icon = option?.icon;
    return (
      <Badge
        variant="secondary"
        className={cn("rounded-[min(6px,var(--radius))]", TONE_CLASSES[option?.tone ?? "neutral"])}
      >
        {Icon && <Icon className="size-3" aria-hidden="true" />}
        {option ? t(option.label) : text}
      </Badge>
    );
  }
  return (
    <span className="block truncate" title={text}>
      {type === "text" && highlight ? <SearchHighlight text={text} /> : text}
    </span>
  );
}
