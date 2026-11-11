import { cn } from "cn";
import { LayoutGroup, motion, MotionConfig } from "motion/react";
import type { HTMLMotionProps } from "motion/react";
import { useId } from "react";

import { useMediaQuery } from "#/hooks/use-media-query.ts";

type SegmentProps = HTMLMotionProps<"div">;

// Only the shared surface/indicator motion is owned here; Tabs and RadioGroup keep selection.
export function Segment({ className, children, ...props }: SegmentProps) {
  const id = useId();
  const isReducedMotion = useMediaQuery("(prefers-reduced-motion: reduce)");
  return (
    <LayoutGroup id={id}>
      <MotionConfig
        reducedMotion={isReducedMotion ? "always" : "never"}
        transition={{ duration: isReducedMotion ? 0 : 0.18, ease: [0.25, 0.1, 0.25, 1] }}
      >
        <motion.div
          {...props}
          layoutScroll
          className={cn(
            "segment group/segment relative isolate flex items-center gap-1 rounded-[calc(var(--radius)*1.2)] bg-muted p-1",
            className,
          )}
        >
          {children}
        </motion.div>
      </MotionConfig>
    </LayoutGroup>
  );
}
