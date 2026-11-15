import { RiLoader4Line } from "@remixicon/react";
import { cn } from "cn";
import type { CSSProperties, ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { LOADING_DELAY_MS } from "./constants/loading.constants.ts";

type LoadingProps = {
  // Milliseconds before it shows; 0 shows it at once, as feedback after a user action does.
  delay?: number;
  // Content shown instead of the spinner and label, such as skeleton rows. Assistive technology
  // skips it and reads the label instead.
  indicator?: ReactNode;
  // The text beside the default spinner, and what assistive technology reads.
  label?: string;
  // Drops the status role. Use it inside a live region that already reports this loading, so it
  // is not announced twice, or where the caller keeps this loading unannounced on purpose.
  silent?: boolean;
  className?: string;
};

// Loading that starts on its own; callers render it only while it lasts. For `delay` it keeps its
// space but stays invisible and outside the accessibility tree, so a fast read never flashes, then
// it shows, as a polite status unless `silent`. A CSS animation delay reveals it, with no timer;
// the reveal is not motion, so it waits under reduced motion too, where the spinner stops turning.
// It is inline, and `className` sets its layout in a chip, a menu row or a page block.
export function Loading({
  delay = LOADING_DELAY_MS,
  indicator,
  label,
  silent = false,
  className,
}: LoadingProps) {
  const { t } = useTranslation(["common"]);
  const text = label ?? t("feedback.loading");
  const style: CSSProperties & { "--loading-delay": string } = {
    "--loading-delay": `${delay}ms`,
  };
  return (
    <span
      role={silent ? undefined : "status"}
      style={style}
      className={cn(
        "inline-flex animate-tn-loading-reveal items-center gap-2 text-muted-foreground",
        className,
      )}
    >
      {indicator === undefined ? (
        <>
          <RiLoader4Line
            aria-hidden="true"
            className="size-4 shrink-0 animate-spin motion-reduce:animate-none"
          />
          {text}
        </>
      ) : (
        <>
          <span aria-hidden="true">{indicator}</span>
          <span className="sr-only">{text}</span>
        </>
      )}
    </span>
  );
}
