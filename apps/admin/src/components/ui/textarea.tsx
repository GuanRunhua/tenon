import { cn } from "cn";
import * as React from "react";

import { FORM_CONTROL_CLASS } from "#/components/ui/input.tsx";

// Local edit (see docs/admin/application.md#components): reads the Form's control tokens as Input does.
function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        "flex field-sizing-content min-h-(--form-control-min-height,--spacing(16)) w-full border-(--form-control-border,var(--input)) bg-(--form-control-background,transparent) px-2.5 py-(--form-control-padding-block,--spacing(2)) text-base transition-colors outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:bg-(--form-control-background,color-mix(in_oklab,var(--input)_50%,transparent)) disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 aria-invalid:focus-visible:ring-destructive/50 md:text-sm dark:bg-(--form-control-background,color-mix(in_oklab,var(--input)_30%,transparent)) dark:disabled:bg-(--form-control-background,color-mix(in_oklab,var(--input)_80%,transparent)) dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 dark:aria-invalid:focus-visible:ring-destructive/50",
        FORM_CONTROL_CLASS,
        className,
      )}
      {...props}
    />
  );
}

export { Textarea };
