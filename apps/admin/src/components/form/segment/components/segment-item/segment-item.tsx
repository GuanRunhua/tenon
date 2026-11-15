import { cn } from "cn";
import { motion } from "motion/react";
import type { ComponentProps } from "react";

type SegmentItemProps = ComponentProps<"button"> & { selected: boolean };

const ITEM_CLASS = cn(
  "relative inline-flex h-8.5 min-w-0 cursor-pointer items-center justify-center gap-1.5 rounded-[min(8px,var(--radius))] font-medium whitespace-nowrap text-secondary-foreground pointer-coarse:min-h-tn-touch-fluid",
  "group-aria-disabled/segment:cursor-wait group-aria-readonly/segment:cursor-wait",
  "disabled:cursor-not-allowed disabled:opacity-45 data-disabled:cursor-not-allowed data-disabled:opacity-45",
  "focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
);

// Base UI's render slot supplies the native semantics, handlers and ref to this visual button.
export function SegmentItem({ selected, className, children, ...props }: SegmentItemProps) {
  return (
    <button
      {...props}
      type="button"
      className={cn(
        ITEM_CLASS,
        // Forced colours drop the indicator's fill, so the selected item draws an outline.
        selected &&
          "text-foreground forced-colors:outline-2 forced-colors:outline-[Highlight]! forced-colors:outline-solid",
        className,
      )}
    >
      {selected && (
        <motion.span
          layoutId="selected"
          aria-hidden="true"
          className="segment-indicator pointer-events-none absolute inset-0 rounded-[inherit] bg-tn-panel shadow-[inset_0_0_0_1px_var(--tn-brand-solid),0_1px_2px_oklch(0_0_0/0.12)]"
        />
      )}
      <span className="relative inline-flex items-center justify-center gap-[inherit]">
        {children}
      </span>
    </button>
  );
}
