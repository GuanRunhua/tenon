import { Checkbox as CheckboxPrimitive } from "@base-ui/react/checkbox";
import { RiCheckLine, RiSubtractLine } from "@remixicon/react";
import { cn } from "cn";

// Indeterminate groups use a dash while retaining the native mixed checked state. The coarse hit
// area is centred at 44px on both axes: absolute insets start inside the 1px border, so they are
// measured from the box's inner size. Base UI renders the root as a span, so the disabled look keys
// on `data-disabled`; `:disabled` never matches it.
function Checkbox({ className, indeterminate, ...props }: CheckboxPrimitive.Root.Props) {
  return (
    <CheckboxPrimitive.Root
      data-slot="checkbox"
      className={cn(
        "peer relative flex size-4 shrink-0 items-center justify-center rounded-[4px] border border-input transition-colors outline-none group-has-disabled/field:opacity-50 group-has-[:focus-visible]/field-label:ring-0 group-has-[:focus-visible]/field-label:not-data-checked:border-input after:absolute after:-inset-x-3 after:-inset-y-2 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 aria-invalid:focus-visible:ring-destructive/50 aria-invalid:aria-checked:border-primary motion-reduce:transition-none dark:bg-input/30 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 dark:aria-invalid:focus-visible:ring-destructive/50 pointer-coarse:after:inset-[calc((100%_-_var(--spacing-tn-touch-fluid))/2)] data-checked:border-primary data-checked:bg-primary data-checked:text-primary-foreground group-has-[:focus-visible]/field-label:data-checked:border-primary dark:data-checked:bg-primary data-disabled:cursor-not-allowed data-disabled:opacity-50",
        className,
      )}
      {...props}
      indeterminate={indeterminate}
    >
      <CheckboxPrimitive.Indicator
        data-slot="checkbox-indicator"
        className="grid place-content-center text-current transition-none [&>svg]:size-3.5"
      >
        {indeterminate ? <RiSubtractLine aria-hidden="true" /> : <RiCheckLine aria-hidden="true" />}
      </CheckboxPrimitive.Indicator>
    </CheckboxPrimitive.Root>
  );
}

export { Checkbox };
