import { cn } from "cn";
import { useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import type { ReactNode } from "react";

import { TenonValue } from "#/components/tenon/tenon-value/tenon-value.tsx";
import type { TenonValueType } from "#/components/tenon/tenon-value/types/tenon-value.types.ts";
import { isEmptyValue } from "#/components/tenon/tenon-value/utils/value-format.util.ts";

import {
  DESCRIPTIONS_CELL_MIN_REM,
  DESCRIPTIONS_GAP_REM,
  getCellWidth,
  getColumnCount,
  getGridTemplate,
  placeItems,
} from "./utils/descriptions-layout.util.ts";
import type { TenonDescriptionsColumns } from "./utils/descriptions-layout.util.ts";

export type { TenonDescriptionsColumns } from "./utils/descriptions-layout.util.ts";

export type TenonDescriptionsLayout = "horizontal" | "vertical";

type TenonDescriptionsItemBase = {
  label: ReactNode;
  // Columns the item covers, clamped to the active count; "full" takes the whole row.
  span?: number | "full";
  // Replaces an empty value's em dash and its "Empty" announcement, such as "Not recorded".
  empty?: ReactNode;
  mono?: boolean;
  // Overrides the block's layout for this item.
  layout?: TenonDescriptionsLayout;
};
// A data member formats through the shared table value presentation.
type TenonDescriptionsValueItem<TData> = {
  [Key in keyof TData & string]: TenonDescriptionsItemBase & {
    key: Key;
    valueType?: TenonValueType<TData, TData[Key]>;
    // An icon-only copy button beside the value, named after a string label.
    copyable?: boolean;
    render?: never;
  };
}[keyof TData & string];
// A special row renders itself; its key need not be a data member. An empty member still shows
// the empty value.
type TenonDescriptionsRenderItem<TData> = TenonDescriptionsItemBase & {
  key: string;
  render: (data: TData) => ReactNode;
  valueType?: never;
  copyable?: never;
};
export type TenonDescriptionsItem<TData> =
  | TenonDescriptionsValueItem<TData>
  | TenonDescriptionsRenderItem<TData>;

type TenonDescriptionsProps<TData> = {
  data: TData;
  items: readonly TenonDescriptionsItem<TData>[];
  // A maximum count that drops columns narrower than 20rem, or exact counts per container width.
  columns?: TenonDescriptionsColumns;
  // Fixes the label track, such as "10rem"; by default it fits the widest label.
  labelWidth?: string;
  layout?: TenonDescriptionsLayout;
  // False keeps labels on one line, stacking the block once the widest exceeds 60% of a cell.
  labelWrap?: boolean;
  className?: string;
};

type MeasuredLayout = { count: number; isStacked: boolean; widestLabel?: number };

// The widest horizontal label's unwrapped width, whatever track holds it now. The computed width
// comes from layout, not transforms, and rounds up so a track of that width never wraps or clips
// the label.
function measureWidestLabel(list: HTMLElement) {
  const labels = Array.from(
    list.querySelectorAll<HTMLElement>(':scope > [data-layout="horizontal"] > dt'),
  );
  for (const label of labels) {
    label.style.setProperty("width", "max-content");
    label.style.setProperty("max-width", "none");
  }
  let widest = 0;
  for (const label of labels) {
    widest = Math.max(widest, Math.ceil(Number.parseFloat(getComputedStyle(label).width) || 0));
  }
  for (const label of labels) {
    label.style.removeProperty("width");
    label.style.removeProperty("max-width");
  }
  return widest;
}

// Read-only label/value pairs for detail pages and panels. The block's own width sets the column
// count and stacks labels above values in narrow cells, so one list serves sheets and full pages.
// Each horizontal item is a subgrid over its column's label and value tracks, and every column's
// label track takes the block's widest label, so cells share one width and labels align across
// rows and columns; a value pulls back into the column gap to sit 0.75rem after its label.
export function TenonDescriptions<TData extends object>({
  data,
  items,
  columns = 1,
  labelWidth,
  layout = "horizontal",
  labelWrap = true,
  className,
}: TenonDescriptionsProps<TData>) {
  const list = useRef<HTMLDListElement>(null);
  const [measured, setMeasured] = useState<MeasuredLayout>(() => ({
    count: getColumnCount(columns, 0),
    isStacked: false,
  }));
  const isLabelOneLine = !labelWrap && labelWidth === undefined;
  // Width comes from layout, not transforms, so an opening dialog's scale does not skew it. An
  // unmeasured (hidden) block keeps its smallest layout with labels beside values.
  const measureLayout = useEffectEvent(() => {
    const element = list.current;
    if (!element) {
      return;
    }
    const rem = Number.parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
    const width = element.clientWidth;
    const count = getColumnCount(columns, width / rem);
    let isStacked = false;
    let widestLabel: number | undefined;
    if (width > 0) {
      const cell = getCellWidth(width, count, DESCRIPTIONS_GAP_REM * rem);
      isStacked = cell < DESCRIPTIONS_CELL_MIN_REM * rem;
      if (labelWidth === undefined) {
        widestLabel = measureWidestLabel(element);
        if (!isStacked && isLabelOneLine) {
          isStacked = widestLabel > cell * 0.6;
        }
      }
    }
    setMeasured((current) =>
      current.count === count &&
      current.isStacked === isStacked &&
      current.widestLabel === widestLabel
        ? current
        : { count, isStacked, widestLabel },
    );
  });
  // Props, labels and language can change the layout on any render; the observer covers resizes.
  useLayoutEffect(() => {
    measureLayout();
  });
  useLayoutEffect(() => {
    const element = list.current;
    if (!element) {
      return;
    }
    // Late web fonts change label widths without resizing the block.
    const handleChange = () => measureLayout();
    const observer =
      typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(handleChange);
    observer?.observe(element);
    document.fonts?.addEventListener("loadingdone", handleChange);
    return () => {
      observer?.disconnect();
      document.fonts?.removeEventListener("loadingdone", handleChange);
    };
  }, []);
  const { count, isStacked, widestLabel } = measured;
  const hasLabelTrack =
    !isStacked && items.some((item) => (item.layout ?? layout) === "horizontal");
  const tracksPerColumn = hasLabelTrack ? 2 : 1;
  const placed = placeItems(
    items.map((item) => item.span),
    count,
  );
  return (
    <dl
      ref={list}
      data-columns={count}
      data-stacked={isStacked || undefined}
      className={cn("m-0 grid gap-x-6 text-sm", className)}
      style={{
        gridTemplateColumns: getGridTemplate(count, {
          hasTrack: hasLabelTrack,
          width: labelWidth,
          widest: widestLabel,
          share: isLabelOneLine ? 0.6 : 0.4,
        }),
      }}
    >
      {items.map((item, index) => {
        const configuredLayout = item.layout ?? layout;
        const isHorizontal = hasLabelTrack && configuredLayout === "horizontal";
        const hasMember = Object.hasOwn(data, item.key);
        const value: unknown = hasMember ? Reflect.get(data, item.key) : undefined;
        const render = hasMember && isEmptyValue(value) ? undefined : item.render;
        // Mono type serves the value; an empty value keeps its plain dash or override.
        const isMono = item.mono === true && (render !== undefined || !isEmptyValue(value));
        const content = render ? (
          render(data)
        ) : (
          <TenonValue
            value={value}
            valueType={item.valueType}
            row={data}
            empty={item.empty}
            truncate={false}
            copyable={item.copyable === true}
            label={typeof item.label === "string" ? item.label : item.key}
          />
        );
        return (
          <div
            key={item.key}
            data-layout={configuredLayout}
            className={cn(
              // The 44px coarse target of a copy or reveal button fits within its own row.
              "grid min-w-0 border-t py-2 pointer-coarse:has-[button]:py-3",
              placed[index]?.isFirstRow && "border-t-0",
              isHorizontal ? "grid-cols-subgrid items-baseline" : "content-start gap-0.5",
            )}
            style={{ gridColumn: `span ${(placed[index]?.span ?? 1) * tracksPerColumn}` }}
          >
            <dt
              className={cn(
                "min-w-0 text-muted-foreground",
                // A wrapping label breaks even an unbroken identifier to stay within its track.
                isLabelOneLine && configuredLayout === "horizontal"
                  ? "max-w-full justify-self-start truncate"
                  : "wrap-anywhere",
              )}
            >
              {item.label}
            </dt>
            <dd
              className={cn(
                "m-0 min-w-0 wrap-anywhere",
                isHorizontal && "col-[2/-1] -ms-3",
                isMono && "font-mono text-xs break-all",
              )}
            >
              {content}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}
