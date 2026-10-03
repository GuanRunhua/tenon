import type { ComponentProps } from "react";

type TenonMarkProps = ComponentProps<"svg">;

// Placeholder mark until the official one exists: a beam end and the tenon projecting from it,
// drawn in a 24-unit view box. The guest brand panel stacks these rectangles into its figure,
// so replacing them here updates both.
export const TENON_MARK_BEAM = { x: 2, y: 12, width: 20, height: 10, opacity: 0.55 } as const;
export const TENON_MARK_TENON = { x: 8, y: 2, width: 8, height: 10 } as const;

// Remix Icon's license forbids building a mark from its icons; keep this drawing original.
export function TenonMark(props: TenonMarkProps) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false" {...props}>
      <rect {...TENON_MARK_BEAM} />
      <rect {...TENON_MARK_TENON} />
    </svg>
  );
}
