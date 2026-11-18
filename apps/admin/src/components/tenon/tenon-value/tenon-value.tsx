import { cn } from "cn";
import type { FlatNamespace } from "i18next";
import { useState } from "react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { TenonCopyButton } from "#/components/tenon/tenon-copy-button/tenon-copy-button.tsx";
import { TenonSearchHighlight } from "#/components/tenon/tenon-search-highlight/tenon-search-highlight.tsx";
import { Badge } from "#/components/ui/badge.tsx";
import { useMinuteTime } from "#/hooks/use-minute-time.ts";
import { STATUS_ICONS } from "#/lib/constants/status-icon.constants.ts";

import type { EnumOptions, TenonValueType } from "./types/tenon-value.types.ts";
import { formatRelativeTime } from "./utils/relative-time.util.ts";
import {
  formatDateValue,
  formatMoneyValue,
  formatNumberValue,
  isEmptyValue,
} from "./utils/value-format.util.ts";

type TenonValueProps<TData> = {
  value: unknown;
  valueType?:
    | TenonValueType<TData, string>
    | TenonValueType<TData, number>
    | TenonValueType<TData, Date>
    | TenonValueType<TData, boolean>;
  row?: TData;
  empty?: ReactNode;
  highlight?: boolean;
  mono?: boolean;
  // Table cells truncate default text to one line; detail lists wrap it instead.
  truncate?: boolean;
} & (
  | { copyable?: false; label?: string }
  // Adds the icon-only copy button beside a non-empty value; `label` names the copied value.
  | { copyable: true; label: string }
);

// Each tone's Badge variant and the icon a coloured option shows without its own, so colour never
// carries the meaning alone; neutral stays the plain secondary badge.
const TONE_BADGES = {
  neutral: { variant: "secondary", icon: undefined },
  info: { variant: "info", icon: STATUS_ICONS.info.line },
  success: { variant: "success", icon: STATUS_ICONS.success.line },
  warning: { variant: "warning", icon: STATUS_ICONS.warning.line },
  error: { variant: "destructive", icon: STATUS_ICONS.error.line },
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

// A badge wider than its cell ends its label with an ellipsis and shows the full label on hover.
function OptionBadge({
  option,
  truncate,
  children,
}: {
  option: EnumOptions<string>[string] | undefined;
  truncate: boolean;
  children: string;
}) {
  const tone = TONE_BADGES[option?.tone ?? "neutral"];
  const Icon = option?.icon ?? tone.icon;
  return (
    <Badge
      variant={tone.variant}
      className="max-w-full rounded-[min(6px,var(--radius))]"
      title={truncate ? children : undefined}
    >
      {Icon && <Icon className="size-3 shrink-0" aria-hidden="true" />}
      <span className="min-w-0 overflow-hidden text-ellipsis">{children}</span>
    </Badge>
  );
}

// Only relative values read the minute clock, so other cells never re-render on its tick.
function RelativeDate({
  dateTime,
  timeZone,
  cutoffDays,
}: {
  dateTime: string;
  timeZone?: string;
  cutoffDays?: number;
}) {
  // Each render measures from the browser clock, which React Compiler would cache.
  "use no memo";
  const { t, i18n } = useTranslation<FlatNamespace[]>(["common"]);
  // The shared minute clock, which pauses while the page is hidden, only triggers re-renders; the
  // difference is measured from the browser clock at render, not from the minute's start.
  useMinuteTime(true);
  const date = new Date(dateTime);
  const relative = formatRelativeTime(date, new Date(), {
    language: i18n.language,
    justNow: t("common:table.justNow"),
    cutoffDays,
  });
  const text =
    "text" in relative
      ? relative.text
      : formatDateValue(date, i18n.language, { type: "date", timeZone })?.text;
  // Hover shows the full date and time, to the second.
  const title = formatDateValue(date, i18n.language, {
    type: "dateTime",
    format: { second: "2-digit" },
    timeZone,
  })?.text;
  return (
    <time dateTime={dateTime} title={title} className="text-muted-foreground tabular-nums">
      {text}
    </time>
  );
}

// The value with its copy button beside its first line, even when the value wraps; a clipboard
// failure's manual copy opens beneath it.
function CopyableValue({
  value,
  label,
  children,
}: {
  value: string;
  label: string;
  children: ReactNode;
}) {
  const [fallbackSlot, setFallbackSlot] = useState<HTMLDivElement | null>(null);
  return (
    <div className="min-w-0">
      <div className="flex min-w-0 items-start gap-1">
        {children}
        <TenonCopyButton value={value} label={label} fallbackContainer={fallbackSlot} />
      </div>
      <div ref={setFallbackSlot} className="mt-2 empty:hidden" />
    </div>
  );
}

// Custom cells share the same empty and value presentation as the composite's default cells.
export function TenonValue<TData>({ copyable, label, ...props }: TenonValueProps<TData>) {
  const content = <FormattedValue {...props} />;
  if (!copyable || isEmptyValue(props.value)) {
    return content;
  }
  // Instants copy as ISO text rather than Date's verbose local string; an invalid Date, like any
  // unreadable value, copies the raw text it displays.
  const text =
    props.value instanceof Date && !Number.isNaN(props.value.getTime())
      ? props.value.toISOString()
      : getRawText(props.value);
  return (
    <CopyableValue value={text} label={label}>
      {content}
    </CopyableValue>
  );
}

function FormattedValue<TData>({
  value,
  valueType = "text",
  row,
  empty,
  highlight = false,
  mono = false,
  truncate = true,
}: Omit<TenonValueProps<TData>, "copyable" | "label">) {
  const { t, i18n } = useTranslation<FlatNamespace[]>(["common"]);
  // The em dash is announced as empty; a visible override, such as "Not recorded", speaks for itself.
  if (isEmptyValue(value)) {
    if (empty !== undefined) {
      return empty;
    }
    return (
      <>
        <span className="text-muted-foreground" aria-hidden="true">
          —
        </span>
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
    const configuration = typeof dateType === "object" ? dateType : undefined;
    const relative = configuration?.relative;
    // Instants serialize with a time; a calendar-only day has no clock time to be relative to.
    if (date && relative && date.dateTime.includes("T")) {
      return (
        <RelativeDate
          dateTime={date.dateTime}
          timeZone={configuration?.timeZone}
          cutoffDays={relative === true ? undefined : relative.cutoffDays}
        />
      );
    }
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
  if (type === "boolean" && typeof value === "boolean") {
    const options =
      typeof valueType === "object" && valueType.type === "boolean" ? valueType.options : undefined;
    if (options) {
      const option = value ? options.true : options.false;
      return (
        <OptionBadge option={option} truncate={truncate}>
          {t(option.label)}
        </OptionBadge>
      );
    }
    return <span>{t(value ? "common:lists.true" : "common:lists.false")}</span>;
  }
  if (typeof valueType === "object" && valueType.type === "enum") {
    // Runtime values can name Object prototypes; only declared entries provide presentation.
    const option = Object.hasOwn(valueType.options, text) ? valueType.options[text] : undefined;
    return (
      <OptionBadge option={option} truncate={truncate}>
        {option ? t(option.label) : text}
      </OptionBadge>
    );
  }
  return (
    <span
      className={cn(truncate && "block truncate", mono && "font-mono")}
      title={truncate ? text : undefined}
    >
      {type === "text" && highlight ? <TenonSearchHighlight text={text} /> : text}
    </span>
  );
}
