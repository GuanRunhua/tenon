import { cn } from "cn";
import type { CSSProperties, ReactNode } from "react";

import { TenonValue } from "#/components/tenon/tenon-value/tenon-value.tsx";
import type { StatusRole } from "#/lib/theme/theme.constants.ts";

export type TenonTimelineItem = {
  key: string;
  title: ReactNode;
  content?: ReactNode;
  // An instant: relative in the default layout, absolute in the time column.
  time?: Date | string;
  // Custom node content, such as an initial or an icon; without it the node is a dot.
  node?: ReactNode;
  nodeShape?: "dot" | "circle" | "square" | "icon";
  tone?: StatusRole | "neutral";
  // The rail down to the next node; the last item draws none.
  rail?: "solid" | "dashed";
  muted?: boolean;
  // Centres the body on the node instead of aligning its first line with it.
  center?: boolean;
  // A field name that leads the item for screen readers, such as "Actor".
  label?: string;
};

type TenonTimelineProps = {
  items: readonly TenonTimelineItem[];
  mode?: "default" | "time-column";
  // Width of the time column, a CSS length.
  timeWidth?: string;
};

const NODE_SHAPES = {
  dot: "",
  circle: "rounded-full bg-muted text-sm font-semibold text-foreground [&_svg]:size-4",
  square: "rounded-md bg-muted text-muted-foreground [&_svg]:size-4",
  icon: "[&_svg]:size-4.5",
} as const;
// TenonValue's tones; a dot takes the tone as its fill, any other node as its colour.
const TONE_COLORS = {
  neutral: "[--timeline-tone:var(--color-muted-foreground)]",
  info: "[--timeline-tone:var(--tn-info-solid)]",
  success: "[--timeline-tone:var(--tn-success-solid)]",
  warning: "[--timeline-tone:var(--tn-warning-solid)]",
  error: "[--timeline-tone:var(--tn-error-solid)]",
} as const;
// Absolute month, day and 24-hour time; the undefined year removes TenonValue's default year.
const COLUMN_TIME = {
  type: "dateTime",
  format: { year: undefined, month: "short", day: "numeric", hourCycle: "h23" },
} as const;
const RELATIVE_TIME = { type: "dateTime", relative: true } as const;

// Events in the caller's order on one vertical rail. Each item draws its node and the rail down to
// the next node, so rails always meet nodes. `time-column` moves an absolute time into its own
// column, folding back to the default layout below a 26rem container.
export function TenonTimeline({
  items,
  mode = "default",
  timeWidth = "7.5rem",
}: TenonTimelineProps) {
  const hasColumn = mode === "time-column";
  const style: CSSProperties & { "--timeline-time-width": string } = {
    "--timeline-time-width": timeWidth,
  };
  return (
    <div className="@container min-w-0">
      <ol className="grid" style={style}>
        {items.map((item, index) => {
          const rail = index < items.length - 1 ? (item.rail ?? "solid") : undefined;
          const shape = item.nodeShape ?? (item.node === undefined ? "dot" : "icon");
          return (
            <li
              key={item.key}
              className={cn(
                "grid grid-cols-[2rem_minmax(0,1fr)] gap-x-3",
                hasColumn &&
                  "grid-cols-[var(--timeline-time-width)_2rem_minmax(0,1fr)] @max-[26rem]:grid-cols-[2rem_minmax(0,1fr)]",
              )}
            >
              {hasColumn && (
                <div className="text-right text-xs leading-8 whitespace-nowrap @max-[26rem]:hidden">
                  {item.time !== undefined && (
                    <TenonValue value={item.time} valueType={COLUMN_TIME} />
                  )}
                </div>
              )}
              <span
                aria-hidden="true"
                className={cn(
                  "flex flex-col items-center [--timeline-rail:var(--color-border)] forced-colors:[--timeline-rail:CanvasText]",
                  item.tone && TONE_COLORS[item.tone],
                )}
              >
                <span
                  className={cn(
                    "grid size-8 shrink-0 place-items-center",
                    NODE_SHAPES[shape],
                    item.tone && shape !== "dot" && "text-(--timeline-tone)",
                  )}
                >
                  {item.node ?? (
                    <span
                      className={cn(
                        "size-2 rounded-full bg-(--timeline-tone,var(--color-muted-foreground))",
                        "forced-color-adjust-none forced-colors:bg-[CanvasText]",
                      )}
                    />
                  )}
                </span>
                {rail && (
                  <span
                    className={cn(
                      "min-h-3 w-0.5 flex-1 forced-color-adjust-none",
                      // Drawn 3px dashes, so even a short rail reads as dashed.
                      rail === "dashed"
                        ? "bg-[repeating-linear-gradient(to_bottom,var(--timeline-rail)_0_3px,transparent_3px_6px)]"
                        : "bg-(--timeline-rail)",
                    )}
                  />
                )}
              </span>
              <div
                className={cn(
                  "grid min-h-8 min-w-0",
                  item.center ? "content-center" : "content-start pt-1.5",
                  rail && "pb-3",
                  item.muted && "text-muted-foreground",
                )}
              >
                {item.label && <span className="sr-only">{item.label}</span>}
                <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5">
                  {/* A title without a time fills the row, so it can lay out its own trailing parts. */}
                  <div
                    className={cn(
                      "min-w-0 font-medium wrap-anywhere",
                      item.time === undefined && "grow",
                    )}
                  >
                    {item.title}
                  </div>
                  {item.time !== undefined && (
                    <span className={cn("text-xs", hasColumn && "hidden @max-[26rem]:inline")}>
                      <TenonValue value={item.time} valueType={RELATIVE_TIME} />
                    </span>
                  )}
                </div>
                {item.content !== undefined && (
                  <div className="text-xs wrap-anywhere text-muted-foreground">{item.content}</div>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
