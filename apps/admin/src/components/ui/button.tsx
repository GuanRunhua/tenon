import { Button as ButtonPrimitive } from "@base-ui/react/button";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "cn";

// Local edits (see docs/admin/ui-primitives.md): a button's height, minimum height and minimum
// width read its own `--button-*` tokens. A `data-form-action` button inside a form sets them from
// the field height, as Input does, and a form accessory sets them itself; elsewhere they are unset
// and each size falls back to its generated height. On coarse pointers `touch-target` gives every
// button a 44px hit area without growing it; `relative` positions that area, and a caller's
// `absolute` or `static` replaces it. A disabled button fades to 50% by `data-disabled`, focusable
// or native, and drops its hover and press through `interactive`; a busy one sits at 80% with the
// progress cursor and keeps pointer events (D-905, D-906).
const buttonVariants = cva(
  "group/button touch-target relative inline-flex min-h-(--button-min-height,auto) min-w-(--button-min-width,auto) shrink-0 items-center justify-center rounded-lg border border-transparent bg-clip-padding text-sm font-medium whitespace-nowrap transition-all outline-none select-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:not-aria-busy:pointer-events-none disabled:not-aria-busy:opacity-50 aria-busy:cursor-progress aria-busy:opacity-80 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 aria-invalid:focus-visible:ring-destructive/50 data-form-action:[--button-height:var(--form-control-box-height)] data-form-action:[--button-min-height:var(--form-control-min-height)] dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 dark:aria-invalid:focus-visible:ring-destructive/50 data-disabled:not-aria-busy:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground",
        outline:
          "border-border bg-background aria-expanded:bg-muted aria-expanded:text-foreground dark:border-input dark:bg-input/30",
        secondary:
          "bg-secondary text-secondary-foreground aria-expanded:bg-secondary aria-expanded:text-secondary-foreground",
        ghost: "aria-expanded:bg-muted aria-expanded:text-foreground",
        destructive:
          "bg-destructive/10 text-destructive focus-visible:border-destructive/40 focus-visible:ring-destructive/20 dark:bg-destructive/20 dark:focus-visible:ring-destructive/40",
        link: "text-primary underline-offset-4",
      },
      size: {
        default:
          "h-(--button-height,--spacing(8)) gap-1.5 px-2.5 has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2",
        xs: "h-(--button-height,--spacing(6)) gap-1 rounded-[min(var(--radius-md),10px)] px-2 text-xs in-data-[slot=button-group]:rounded-lg has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 [&_svg:not([class*='size-'])]:size-3",
        sm: "h-(--button-height,--spacing(7)) gap-1 rounded-[min(var(--radius-md),12px)] px-2.5 text-[0.8rem] in-data-[slot=button-group]:rounded-lg has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 [&_svg:not([class*='size-'])]:size-3.5",
        lg: "h-(--button-height,--spacing(9)) gap-1.5 px-2.5 has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2",
        icon: "size-8",
        "icon-xs":
          "size-6 rounded-[min(var(--radius-md),10px)] in-data-[slot=button-group]:rounded-lg [&_svg:not([class*='size-'])]:size-3",
        "icon-sm":
          "size-7 rounded-[min(var(--radius-md),12px)] in-data-[slot=button-group]:rounded-lg",
        "icon-lg": "size-9",
      },
      // Hover and press, which a disabled Button drops.
      interactive: {
        true: "active:not-aria-[haspopup]:translate-y-px",
        false: "",
      },
    },
    compoundVariants: [
      { variant: "default", interactive: true, className: "hover:bg-tn-brand-solid-hover" },
      {
        variant: "outline",
        interactive: true,
        className: "hover:bg-muted hover:text-foreground dark:hover:bg-input/50",
      },
      {
        variant: "secondary",
        interactive: true,
        className: "hover:bg-[color-mix(in_oklch,var(--secondary),var(--foreground)_5%)]",
      },
      {
        variant: "ghost",
        interactive: true,
        className: "hover:bg-muted hover:text-foreground dark:hover:bg-muted/50",
      },
      {
        variant: "destructive",
        interactive: true,
        className: "hover:bg-destructive/20 dark:hover:bg-destructive/30",
      },
      { variant: "link", interactive: true, className: "hover:underline" },
    ],
    defaultVariants: {
      variant: "default",
      size: "default",
      interactive: true,
    },
  },
);

function Button({
  className,
  variant = "default",
  size = "default",
  ...props
}: ButtonPrimitive.Props & Omit<VariantProps<typeof buttonVariants>, "interactive">) {
  return (
    <ButtonPrimitive
      data-slot="button"
      className={cn(buttonVariants({ variant, size, interactive: !props.disabled, className }))}
      {...props}
    />
  );
}

export { Button, buttonVariants };
