import { Input as InputPrimitive } from "@base-ui/react/input";
import { cn } from "cn";
import * as React from "react";

// Local edit (see docs/admin/application.md#components): recipe controls read the Form's
// `--form-control-*` tokens, which are unset outside a form, so each falls back to its generated
// value there and a caller's class still replaces it; a `color-mix()` fallback spells out a
// generated opacity utility, such as `bg-input/30`. This part is shared by every recipe control:
// border widths, radius, and the disabled or read-only fill, which the control redirects to the
// form's muted token so its background utilities in every state paint it.
const FORM_CONTROL_CLASS =
  "rounded-(--form-control-radius,var(--radius)) border-(length:--form-control-border-width,1px) border-b-(length:--form-control-bottom-width,1px) [&:is(:disabled,[aria-disabled=true])]:[--form-control-background:var(--form-control-disabled-background)] [&[readonly]:not(:disabled,[aria-disabled=true])]:[--form-control-background:var(--form-control-readonly-background)]";

function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  return (
    <InputPrimitive
      type={type}
      data-slot="input"
      className={cn(
        "h-(--form-control-box-height,--spacing(8)) min-h-(--form-control-min-height,auto) w-full min-w-0 border-(--form-control-border,var(--input)) bg-(--form-control-background,transparent) px-2.5 py-1 text-base transition-colors outline-none file:inline-flex file:h-6 file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:cursor-not-allowed disabled:bg-(--form-control-background,color-mix(in_oklab,var(--input)_50%,transparent)) disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 aria-invalid:focus-visible:ring-destructive/50 md:text-sm dark:bg-(--form-control-background,color-mix(in_oklab,var(--input)_30%,transparent)) dark:disabled:bg-(--form-control-background,color-mix(in_oklab,var(--input)_80%,transparent)) dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 dark:aria-invalid:focus-visible:ring-destructive/50",
        FORM_CONTROL_CLASS,
        className,
      )}
      {...props}
    />
  );
}

export { FORM_CONTROL_CLASS, Input };
