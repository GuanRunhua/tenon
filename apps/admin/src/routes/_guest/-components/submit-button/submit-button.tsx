import { RiLoader4Line } from "@remixicon/react";
import type { ReactNode } from "react";

import { Button } from "#/components/ui/button.tsx";

type SubmitButtonProps = { isPending: boolean; isDisabled?: boolean; children: ReactNode };

// Keep keyboard focus during requests and prevent a repeat write whose previous result is still unknown.
export function SubmitButton({ isPending, isDisabled, children }: SubmitButtonProps) {
  return (
    // Focus stays on the button while it waits, so keyboard users keep their place.
    <Button
      type="submit"
      disabled={isPending || isDisabled}
      focusableWhenDisabled
      className="h-10 w-full pointer-coarse:h-11"
    >
      {isPending && <RiLoader4Line aria-hidden="true" className="animate-spin" />}
      {children}
    </Button>
  );
}
