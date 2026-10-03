import { RiLoader4Line } from "@remixicon/react";
import type { ReactNode } from "react";

import { Button } from "#/components/ui/button.tsx";

type SubmitButtonProps = { isPending: boolean; children: ReactNode };

export function SubmitButton({ isPending, children }: SubmitButtonProps) {
  return (
    // Focus stays on the button while it waits, so keyboard users keep their place.
    <Button
      type="submit"
      disabled={isPending}
      focusableWhenDisabled
      className="h-10 w-full pointer-coarse:h-11"
    >
      {isPending && <RiLoader4Line aria-hidden="true" className="animate-spin" />}
      {children}
    </Button>
  );
}
