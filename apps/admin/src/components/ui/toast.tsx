import { Toast as ToastPrimitive } from "@base-ui/react/toast";
import { RiCloseLine, RiLoaderLine } from "@remixicon/react";
import { cn } from "cn";
import { useEffect, useState } from "react";
import type * as React from "react";
import { useTranslation } from "react-i18next";

import { Button } from "#/components/ui/button.tsx";
import { STATUS_ICONS } from "#/lib/constants/status-icon.constants.ts";
import { TOAST_TIMEOUT } from "#/lib/constants/toast.constants.ts";

const toast = ToastPrimitive.createToastManager();

function ToastProvider({ ...props }: ToastPrimitive.Provider.Props) {
  return <ToastPrimitive.Provider {...props} />;
}

function ToastPortal({ ...props }: ToastPrimitive.Portal.Props) {
  return <ToastPrimitive.Portal data-slot="toast-portal" {...props} />;
}

function ToastViewport({ className, ...props }: ToastPrimitive.Viewport.Props) {
  const { t } = useTranslation(["common"]);
  const isEmpty = ToastPrimitive.useToastManager().toasts.length === 0;
  const [isWindowBlurred, setIsWindowBlurred] = useState(false);
  // Base UI pauses the timers while the window is blurred, listening only while toasts exist, and
  // exposes neither; the countdown bars pause on the same events.
  useEffect(() => {
    if (isEmpty) {
      return undefined;
    }
    const controller = new AbortController();
    window.addEventListener("blur", () => setIsWindowBlurred(true), { signal: controller.signal });
    window.addEventListener("focus", () => setIsWindowBlurred(false), {
      signal: controller.signal,
    });
    return () => controller.abort();
  }, [isEmpty]);
  return (
    <ToastPrimitive.Viewport
      data-slot="toast-viewport"
      data-window-blurred={isWindowBlurred || undefined}
      aria-label={t("toast.notifications")}
      className={cn(
        "pointer-events-none fixed inset-x-4 bottom-[calc(--spacing(4)+var(--page-footer-toolbar-height,0px))] z-50 mx-auto w-auto max-w-sm outline-none sm:right-4 sm:left-auto sm:mx-0 sm:w-full",
        className,
      )}
      {...props}
    />
  );
}

function Toast({ className, ...props }: ToastPrimitive.Root.Props) {
  return (
    <ToastPrimitive.Root
      data-slot="toast"
      className={cn(
        "group/toast pointer-events-auto absolute right-0 bottom-0 z-[calc(1000-var(--toast-index))] w-full origin-bottom rounded-2xl border bg-popover text-popover-foreground shadow-lg will-change-transform outline-none select-text focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 motion-reduce:transition-none",
        "[--gap:0.75rem] [--height:var(--toast-frontmost-height,var(--toast-height))] [--offset-y:calc(var(--toast-offset-y)*-1+calc(var(--toast-index)*var(--gap)*-1)+var(--toast-swipe-movement-y))] [--peek:0.75rem] [--scale:calc(max(0,1-(var(--toast-index)*0.1)))] [--shrink:calc(1-var(--scale))]",
        "h-(--height) [transform:translateX(var(--toast-swipe-movement-x))_translateY(calc(var(--toast-swipe-movement-y)-(var(--toast-index)*var(--peek))-(var(--shrink)*var(--height))))_scale(var(--scale))] [transition:transform_500ms_cubic-bezier(0.22,1,0.36,1),opacity_500ms,height_150ms]",
        "after:absolute after:top-full after:left-0 after:h-[calc(var(--gap)+1px)] after:w-full after:content-['']",
        "data-expanded:h-(--toast-height) data-expanded:[transform:translateX(var(--toast-swipe-movement-x))_translateY(var(--offset-y))]",
        "data-limited:opacity-0 data-starting-style:[transform:translateY(150%)]",
        "[&[data-ending-style]:not([data-limited]):not([data-swipe-direction])]:[transform:translateY(150%)]",
        "data-ending-style:data-[swipe-direction=down]:[transform:translateY(calc(var(--toast-swipe-movement-y)+150%))]",
        "data-ending-style:data-[swipe-direction=left]:[transform:translateX(calc(var(--toast-swipe-movement-x)-150%))_translateY(var(--offset-y))]",
        "data-ending-style:data-[swipe-direction=right]:[transform:translateX(calc(var(--toast-swipe-movement-x)+150%))_translateY(var(--offset-y))]",
        "data-ending-style:data-[swipe-direction=up]:[transform:translateY(calc(var(--toast-swipe-movement-y)-150%))]",
        "data-expanded:data-ending-style:data-[swipe-direction=down]:[transform:translateY(calc(var(--toast-swipe-movement-y)+150%))]",
        "data-expanded:data-ending-style:data-[swipe-direction=left]:[transform:translateX(calc(var(--toast-swipe-movement-x)-150%))_translateY(var(--offset-y))]",
        "data-expanded:data-ending-style:data-[swipe-direction=right]:[transform:translateX(calc(var(--toast-swipe-movement-x)+150%))_translateY(var(--offset-y))]",
        "data-expanded:data-ending-style:data-[swipe-direction=up]:[transform:translateY(calc(var(--toast-swipe-movement-y)-150%))]",
        className,
      )}
      {...props}
    />
  );
}

function ToastContent({ className, ...props }: ToastPrimitive.Content.Props) {
  return (
    <ToastPrimitive.Content
      data-slot="toast-content"
      className={cn(
        "relative flex h-full items-center gap-3 overflow-hidden rounded-[inherit] p-4 transition-opacity duration-250 ease-[cubic-bezier(0.22,1,0.36,1)] data-behind:opacity-0 data-expanded:opacity-100 motion-reduce:transition-none",
        className,
      )}
      {...props}
    />
  );
}

function ToastTitle({ className, ...props }: ToastPrimitive.Title.Props) {
  return (
    <ToastPrimitive.Title
      data-slot="toast-title"
      className={cn("text-sm font-medium", className)}
      {...props}
    />
  );
}

function ToastDescription({ className, ...props }: ToastPrimitive.Description.Props) {
  return (
    <ToastPrimitive.Description
      data-slot="toast-description"
      className={cn("text-sm text-muted-foreground", className)}
      {...props}
    />
  );
}

function ToastAction({
  className,
  render = <Button type="button" variant="outline" size="sm" />,
  ...props
}: ToastPrimitive.Action.Props) {
  return (
    <ToastPrimitive.Action
      data-slot="toast-action"
      render={render}
      className={cn("shrink-0", className)}
      {...props}
    />
  );
}

function ToastClose({
  className,
  children,
  render = <Button type="button" variant="ghost" size="icon-sm" />,
  ...props
}: ToastPrimitive.Close.Props) {
  const { t } = useTranslation(["common"]);
  return (
    <ToastPrimitive.Close
      data-slot="toast-close"
      aria-label={t("toast.close")}
      render={render}
      className={cn("relative shrink-0 text-muted-foreground hover:text-foreground", className)}
      {...props}
    >
      {children ?? <RiCloseLine aria-hidden="true" />}
    </ToastPrimitive.Close>
  );
}

function ToastIcon({ type }: { type: string | undefined }) {
  let icon: React.ReactNode = null;

  if (type === "success" || type === "info" || type === "warning" || type === "error") {
    const StatusIcon = STATUS_ICONS[type].filled;
    icon = <StatusIcon className="text-tn-tone-icon" aria-hidden="true" />;
  }

  if (type === "loading") {
    icon = <RiLoaderLine className="animate-spin motion-reduce:animate-none" aria-hidden="true" />;
  }

  if (!icon) {
    return null;
  }

  return (
    <span
      data-slot="toast-icon"
      className="shrink-0 [&_svg]:pointer-events-none [&_svg:not([class*='size-'])]:size-4"
    >
      {icon}
    </span>
  );
}

function ToastList() {
  const { toasts } = ToastPrimitive.useToastManager();

  return toasts.map((toastItem) => {
    // Base UI times every toast but a loading one, for its own timeout or the Toaster's.
    const timeout = toastItem.type === "loading" ? 0 : (toastItem.timeout ?? TOAST_TIMEOUT);
    const countdownStyle: React.CSSProperties & { "--toast-timeout": string } = {
      "--toast-timeout": `${timeout}ms`,
    };
    return (
      // A toast colours its icon and countdown through its own tone, brand when untyped; a tone does
      // not cross the portal.
      <Toast
        key={toastItem.id}
        toast={toastItem}
        data-tone={toastItem.type === "loading" ? undefined : (toastItem.type ?? "brand")}
      >
        <ToastContent>
          <ToastIcon type={toastItem.type} />
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <ToastTitle />
            <ToastDescription />
          </div>
          <ToastAction />
          <ToastClose />
          {timeout > 0 && (
            // Each update restarts the bar, but Base UI restarts its timer only for an update that
            // names a timeout, so a timed toast's updates name one. It pauses whenever Base UI's
            // timers do: expanded, or the window blurred.
            <span
              key={toastItem.updateKey}
              data-slot="toast-countdown"
              aria-hidden="true"
              style={countdownStyle}
              className="absolute inset-x-0 bottom-0 h-0.5 origin-left animate-tn-toast-countdown bg-tn-tone-icon group-data-expanded/toast:paused in-data-window-blurred:paused"
            />
          )}
        </ToastContent>
      </Toast>
    );
  });
}

function Toaster({ children, toastManager = toast, ...props }: ToastPrimitive.Provider.Props) {
  return (
    <ToastProvider toastManager={toastManager} timeout={TOAST_TIMEOUT} {...props}>
      {children}
      <ToastPortal>
        <ToastViewport>
          <ToastList />
        </ToastViewport>
      </ToastPortal>
    </ToastProvider>
  );
}

const createToastManager = ToastPrimitive.createToastManager;
const useToastManager = ToastPrimitive.useToastManager;

export {
  Toaster,
  Toast,
  ToastAction,
  ToastClose,
  ToastContent,
  ToastDescription,
  ToastPortal,
  ToastProvider,
  ToastTitle,
  ToastViewport,
  createToastManager,
  toast,
  useToastManager,
};
