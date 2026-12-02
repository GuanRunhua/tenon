import { RiLoader4Line } from "@remixicon/react";
import type { ComponentProps } from "react";

import { Button } from "#/components/ui/button.tsx";

import { useTenonFormConfig } from "../../hooks/use-tenon-form-config.ts";

// Button props without type, which stays submit. A `render` element must be a native button with no
// type other than submit: a non-native element loses native submission, and its type wins the merge.
export type TenonFormSubmitProps = Omit<ComponentProps<typeof Button>, "type"> & {
  // Holds the button busy beyond the form's own submission, such as an overlay closing after a save.
  isPending?: boolean;
};

// Pending while the form's submission module holds a submission, never for a pristine or invalid
// form, so pressing it still validates. It stays focusable, so keyboard users keep their place; its
// dimmed and busy looks come from Button.
export function TenonFormSubmit({
  isPending,
  disabled,
  children,
  ...props
}: TenonFormSubmitProps & { isPending: boolean }) {
  const { disabled: isFormDisabled } = useTenonFormConfig();
  return (
    <Button
      {...props}
      type="submit"
      data-form-action=""
      focusableWhenDisabled
      aria-busy={isPending}
      disabled={isPending || isFormDisabled || disabled}
    >
      {isPending && (
        <RiLoader4Line aria-hidden="true" className="animate-spin motion-reduce:animate-none" />
      )}
      {children}
    </Button>
  );
}
