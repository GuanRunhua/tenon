import { RiLoader4Line } from "@remixicon/react";
import type { ReactNode, ComponentProps } from "react";

import { Button } from "#/components/ui/button.tsx";
import { cn } from "#/lib/utils/class-names.util.ts";

type SubmitButtonProps = {
  isPending: boolean;
  isDisabled?: boolean;
  children: ReactNode;
  className?: string;
  variant?: ComponentProps<typeof Button>["variant"];
};

// Keep keyboard focus during pending requests and respect the owning form's submit guard.
export function SubmitButton({
  isPending,
  isDisabled,
  children,
  className,
  variant,
}: SubmitButtonProps) {
  return (
    // Focus stays on the button while it waits, so keyboard users keep their place.
    <Button
      type="submit"
      data-form-action=""
      variant={variant}
      disabled={isPending || isDisabled}
      focusableWhenDisabled
      aria-busy={isPending}
      className={cn("h-10 w-full pointer-coarse:h-11", className)}
    >
      {isPending && <RiLoader4Line aria-hidden="true" className="animate-spin" />}
      {children}
    </Button>
  );
}
