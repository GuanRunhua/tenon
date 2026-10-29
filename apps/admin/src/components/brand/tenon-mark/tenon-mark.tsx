import type { ComponentProps } from "react";

type TenonMarkProps = ComponentProps<"svg"> & {
  variant?: "optical" | "display";
};

const OPTICAL_PATHS = [
  "M1 2H11V11H6V7H1Z",
  "M1 12H12V17H1Z",
  "M6 18H11V22H6Z",
  "M12 7L16 3Q17 2 18 2H23V7H18V17Q18 18 17 19L14 22H13V7Z",
  "M19 12H23V17H19Z",
];
const DISPLAY_PATHS = [
  "M0 0H49V50H24V24H0Z",
  "M0 52H58V75H0Z",
  "M24 77H49V100H24Z",
  "M51 24L72 3Q75 0 79 0H108V24H84V75Q84 79 81 82L62 100H60V24Z",
  "M86 52H108V75H86Z",
];

// The optical drawing keeps one-pixel seams at the shared 24px header size.
export function TenonMark({ variant = "optical", ...props }: TenonMarkProps) {
  return (
    <svg
      viewBox={variant === "display" ? "0 0 108 100" : "0 0 24 24"}
      fill="currentColor"
      aria-hidden="true"
      focusable="false"
      {...props}
    >
      {(variant === "display" ? DISPLAY_PATHS : OPTICAL_PATHS).map((path) => (
        <path key={path} d={path} />
      ))}
    </svg>
  );
}
