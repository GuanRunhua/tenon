import { RiCheckLine, RiFileCopyLine } from "@remixicon/react";
import { cn } from "cn";
import { useEffect, useId, useRef, useState } from "react";
import type { ComponentProps, ReactNode, Ref } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";

import { Button } from "#/components/ui/button.tsx";
import { Textarea } from "#/components/ui/textarea.tsx";
import { Tooltip, TooltipContent, TooltipTrigger } from "#/components/ui/tooltip.tsx";

const COPIED_RESET_MS = 2000;

type TenonCopyButtonProps = {
  value: string;
  // The copied value's name, such as "Request ID": it names the icon-only button and the
  // manual-copy textarea.
  label: string;
  // The labelled button's text; without it the button is icon-only.
  children?: ReactNode;
  // The labelled button's variant; the icon-only button is always ghost.
  variant?: ComponentProps<typeof Button>["variant"];
  className?: string;
  // Where the manual-copy fallback renders when the caller owns the layout, such as below a value
  // row or in a dialog body; by default it follows the button.
  fallbackContainer?: HTMLElement | null;
  ref?: Ref<HTMLButtonElement>;
};

type CopyState = { outcome: "idle" | "copied" | "failed"; attempt: number };

// Every copy action gives in-place feedback: the icon swaps to a check (icon-only adds a "Copied"
// tooltip, labelled swaps its text) for 2 seconds, announced politely. Without clipboard access a
// selected read-only textarea named after the value offers manual copying until a later copy works.
export function TenonCopyButton({
  value,
  label,
  children,
  variant = "outline",
  className,
  fallbackContainer,
  ref,
}: TenonCopyButtonProps) {
  const { t } = useTranslation(["common"]);
  // Each attempt is a new state, so a repeated success restarts its reset and a repeated failure
  // selects the text again.
  const [state, setState] = useState<CopyState>({ outcome: "idle", attempt: 0 });
  const [announcement, setAnnouncement] = useState("");
  const textarea = useRef<HTMLTextAreaElement>(null);
  const hintId = useId();
  const isCopied = state.outcome === "copied";
  useEffect(() => {
    if (state.outcome === "copied") {
      const timer = setTimeout(
        () => setState((current) => ({ ...current, outcome: "idle" })),
        COPIED_RESET_MS,
      );
      return () => clearTimeout(timer);
    }
    if (state.outcome === "failed") {
      textarea.current?.focus();
      textarea.current?.select();
    }
  }, [state]);
  // The polite region exists from mount; an invisible suffix makes a repeated message a change.
  function announce(message: string) {
    setAnnouncement((previous) => (previous === message ? `${message}\u200b` : message));
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setState((current) => ({ outcome: "copied", attempt: current.attempt + 1 }));
      announce(t("actions.copied"));
    } catch {
      setState((current) => ({ outcome: "failed", attempt: current.attempt + 1 }));
      announce(t("copy.fallback"));
    }
  }
  const icon = isCopied ? (
    <RiCheckLine aria-hidden="true" />
  ) : (
    <RiFileCopyLine aria-hidden="true" />
  );
  const liveRegion = (
    <span className="sr-only" aria-live="polite">
      {announcement}
    </span>
  );
  // A mono value's type and break-all wrapping stay with the value, not its manual copy.
  const fallback = state.outcome === "failed" && (
    <div className="grid gap-2 font-sans break-normal">
      <p id={hintId} className="text-sm text-muted-foreground">
        {t("copy.fallback")}
      </p>
      <Textarea
        ref={textarea}
        readOnly
        value={value}
        aria-label={label}
        aria-describedby={hintId}
        autoCapitalize="none"
        spellCheck={false}
        className="font-mono"
      />
    </div>
  );
  return (
    <>
      {children === undefined ? (
        // Positioned, so the visually hidden live region stays inside any scroller around it.
        <span className="relative inline-flex shrink-0">
          <Tooltip open={isCopied}>
            <TooltipTrigger
              render={
                <Button
                  ref={ref}
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  // Negative margins keep the 20px text line (the 44px coarse-pointer floor
                  // included), so a copyable value shares its neighbours' baseline.
                  className={cn("-my-1 pointer-coarse:-my-3", className)}
                  aria-label={t(isCopied ? "copy.copiedLabel" : "copy.label", { label })}
                  onClick={() => void copy()}
                />
              }
            >
              {icon}
            </TooltipTrigger>
            <TooltipContent>{t("actions.copied")}</TooltipContent>
          </Tooltip>
          {liveRegion}
        </span>
      ) : (
        <>
          <Button
            ref={ref}
            type="button"
            variant={variant}
            className={className}
            onClick={() => void copy()}
          >
            {icon}
            {isCopied ? t("actions.copied") : children}
          </Button>
          {liveRegion}
        </>
      )}
      {fallbackContainer ? fallback && createPortal(fallback, fallbackContainer) : fallback}
    </>
  );
}
