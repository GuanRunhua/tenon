import { cn } from "cn";
import { m } from "motion/react";
import type { ComponentProps } from "react";

type SegmentItemProps = ComponentProps<"button"> & { selected: boolean };

// Base UI's render slot supplies the native semantics, handlers and ref to this visual button.
export function SegmentItem({ selected, className, children, ...props }: SegmentItemProps) {
  return (
    <button {...props} type="button" className={cn("segment-item", className)}>
      {selected && <m.span layoutId="selected" aria-hidden="true" className="segment-indicator" />}
      <span className="relative inline-flex items-center justify-center gap-[inherit]">
        {children}
      </span>
    </button>
  );
}
