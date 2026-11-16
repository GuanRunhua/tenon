import { RiCloseLine } from "@remixicon/react";
import type { RemixiconComponentType } from "@remixicon/react";
import { useComposedRefs } from "motion/react";
import { useLayoutEffect, useRef } from "react";
import type { ComponentProps, ReactNode } from "react";
import { flushSync } from "react-dom";
import { useTranslation } from "react-i18next";

import { useTenonConfig } from "#/components/tenon/tenon-config-provider/hooks/use-tenon-config.ts";
import { Alert, AlertDescription, AlertTitle } from "#/components/ui/alert.tsx";
import { Button } from "#/components/ui/button.tsx";
import { REDUCED_MOTION_QUERY } from "#/lib/constants/appearance.constants.ts";
import { STATUS_ICONS } from "#/lib/constants/status-icon.constants.ts";
import type { StatusRole } from "#/lib/theme/theme.constants.ts";
import { cn } from "#/lib/utils/class-names.util.ts";

type TenonAlertProps = Omit<ComponentProps<"div">, "title" | "children" | "onClose"> & {
  status?: StatusRole;
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  icon?: RemixiconComponentType | false;
  // Off keeps the 1px border box, so the notice keeps its size.
  bordered?: boolean;
  onClose?: () => void;
};

// Inline feedback stays ordinary content; its owner controls announcements, actions and removal.
export function TenonAlert({
  status = "info",
  title,
  description,
  actions,
  icon,
  bordered = true,
  onClose,
  className,
  role,
  ref,
  ...props
}: TenonAlertProps) {
  const { t } = useTranslation(["common"]);
  const config = useTenonConfig().components.alert;
  const root = useRef<HTMLDivElement>(null);
  const mergedRef = useComposedRefs(root, ref);
  const entry = useRef<Animation | null>(null);
  const exit = useRef<Animation | null>(null);
  // Only a real mount appears; locale, theme, config and content rerenders never replay it.
  useLayoutEffect(() => {
    const element = root.current;
    if (element && !matchMedia(REDUCED_MOTION_QUERY).matches) {
      // A lone offset-0 keyframe animates towards the caller's own opacity and transform.
      entry.current = element.animate([{ offset: 0, opacity: 0, transform: "translateY(-4px)" }], {
        duration: 200,
        easing: "cubic-bezier(0.2, 0.65, 0.3, 1)",
      });
    }
    return () => {
      const animations = [entry.current, exit.current];
      entry.current = null;
      exit.current = null;
      animations.forEach((animation) => animation?.cancel());
    };
  }, []);
  const preset = STATUS_ICONS[status];
  const PresetIcon = config.isIconFilled ? preset.filled : preset.line;
  const Icon = icon === undefined ? PresetIcon : icon;
  // Only a notice without details or actions keeps a regular-weight title.
  const isTitleOnly = description === undefined && actions === undefined;

  // Only a built-in Close animates; the owner still decides removal and surviving focus.
  function close() {
    const element = root.current;
    if (!onClose || !element || exit.current) {
      return;
    }
    if (matchMedia(REDUCED_MOTION_QUERY).matches) {
      entry.current?.cancel();
      onClose();
      return;
    }
    // Read the live paint before retiring an unfinished entry, so the exit continues from it.
    const computedStyle = getComputedStyle(element);
    const from = { opacity: computedStyle.opacity, transform: computedStyle.transform };
    const box = {
      height: computedStyle.height,
      paddingTop: computedStyle.paddingTop,
      paddingBottom: computedStyle.paddingBottom,
      borderTopWidth: computedStyle.borderTopWidth,
      borderBottomWidth: computedStyle.borderBottomWidth,
      marginTop: computedStyle.marginTop,
      marginBottom: computedStyle.marginBottom,
    };
    // A direct vertical flex stack keeps one row gap for a notice with a neighbour. Fold it and the
    // notice's own margins by reading layout only, so scroll offsets stay put and removal leaves
    // following content where the fold ended. A grid row gap cannot shrink from the item side, so
    // grid, row and block-collapse layouts keep their reflow at removal.
    const parentStyle = element.parentElement && getComputedStyle(element.parentElement);
    const neighbour = element.previousElementSibling ?? element.nextElementSibling;
    const gap =
      parentStyle?.display.endsWith("flex") && parentStyle.flexDirection === "column" && neighbour
        ? Number.parseFloat(parentStyle.rowGap) || 0
        : 0;
    entry.current?.cancel();
    // The content fades while the box holds, then the box folds so following content settles.
    const animation = element.animate(
      [
        { ...from, ...box, overflow: "hidden" },
        { offset: 0.35, opacity: 0, ...box, easing: "cubic-bezier(0.4, 0, 0.2, 1)" },
        {
          opacity: 0,
          height: "0px",
          paddingTop: 0,
          paddingBottom: 0,
          borderTopWidth: 0,
          borderBottomWidth: 0,
          marginTop: `${-gap}px`,
          marginBottom: 0,
          overflow: "hidden",
        },
      ],
      { duration: 240, fill: "forwards" },
    );
    exit.current = animation;
    const finish = () => {
      if (exit.current !== animation) {
        return;
      }
      exit.current = null;
      // Commit owner removal before restoring the fill so a closed notice cannot flash back.
      flushSync(onClose);
      animation.cancel();
    };
    void animation.finished.then(finish, finish);
  }
  return (
    <Alert
      {...props}
      ref={mergedRef}
      role={role}
      data-status={status}
      data-tone={status}
      // The strong level changes the surface, border, icon and description, never the title's `fg`.
      data-tone-level={config.isSurfaceEmphasized ? "strong" : undefined}
      className={cn(
        "bg-tn-tone-surface",
        bordered ? "border-tn-tone-border" : "border-transparent",
        // The notice's own width decides where its actions sit.
        actions !== undefined && "@container/alert",
        className,
      )}
    >
      <div
        className={cn(
          "grid gap-x-2",
          // A title-row action overhangs the 20px first line: by 4px at 28px, by 12px at the 44px
          // coarse floor, which goes once Buttons keep their size on touch (D-833).
          actions !== undefined && "@min-[30rem]/alert:pt-1 pointer-coarse:@min-[30rem]/alert:pt-3",
        )}
        style={{
          gridTemplateColumns: `${Icon ? "auto " : ""}minmax(0, 1fr)${onClose ? " auto" : ""}`,
        }}
      >
        {Icon && (
          <Icon
            aria-hidden="true"
            // Centred on the title's 20px first line, which stays put when the title wraps.
            className="col-start-1 size-4 translate-y-0.5 self-start text-tn-tone-icon"
          />
        )}
        <div
          className={cn(
            "col-start-1 min-w-0 wrap-anywhere",
            Icon && "col-start-2",
            actions !== undefined &&
              "@min-[30rem]/alert:flex @min-[30rem]/alert:items-start @min-[30rem]/alert:gap-2",
          )}
        >
          <div className="min-w-0 flex-1">
            <AlertTitle
              className={cn(
                "font-normal",
                !isTitleOnly && "font-medium",
                config.isTitleColored ? "text-tn-tone-fg" : "text-foreground",
              )}
            >
              {title}
            </AlertTitle>
            {description !== undefined && (
              <AlertDescription className="mt-1 text-wrap text-tn-tone-fg-muted">
                {description}
              </AlertDescription>
            )}
          </div>
          {actions !== undefined && (
            // Below the text while narrow; from 30rem wide, in the title row centred on its first
            // line, so the description stays under the title.
            <div
              className={cn(
                "mt-3 flex min-w-0 flex-wrap gap-2",
                "@min-[30rem]/alert:-mt-1 @min-[30rem]/alert:max-w-2/5 @min-[30rem]/alert:shrink-0",
                "pointer-coarse:@min-[30rem]/alert:-mt-3",
              )}
            >
              {actions}
            </div>
          )}
        </div>
        {onClose && (
          // A box one title line high centres the 24px target, or the absolute 44px coarse one,
          // on the first line at every root size; the button overflows it instead of growing the row.
          <div
            className={cn("col-start-2 flex h-5 items-center self-start", Icon && "col-start-3")}
          >
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              className="text-muted-foreground"
              aria-label={t("actions.close")}
              onClick={close}
            >
              <RiCloseLine aria-hidden="true" />
            </Button>
          </div>
        )}
      </div>
    </Alert>
  );
}
