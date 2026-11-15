import { RiEyeLine, RiEyeOffLine } from "@remixicon/react";
import { cn } from "cn";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { ErrorReference } from "#/components/errors/error-reference/error-reference.tsx";
import { Loading } from "#/components/feedback/loading/loading.tsx";
import { Button } from "#/components/ui/button.tsx";

// Visible head/tail characters of a value on the page, such as `{ head: 3, tail: 4 }` for 138****5678.
type MaskEnds = { head?: number; tail?: number };

type TenonMaskedTextProps = {
  // The value's name in the toggle's names, such as "password" for "Show password".
  label: string;
  // Starts revealed, as the one-time credential slip does.
  defaultRevealed?: boolean;
  // Formats the revealed value, such as a password in groups of four.
  format?: (value: string) => string;
  className?: string;
} & (
  | {
      // The full value is on the page, so reveal toggles locally.
      value: string;
      // Text shown while hidden: a literal string, or the value's visible ends. Default: 16 bullets.
      mask?: string | MaskEnds;
      reveal?: never;
    }
  | {
      value?: never;
      // A literal such as the server's "138****5678", since the full value is not on the page.
      mask?: string;
      // Loads the full value on the first reveal; it is kept while mounted.
      reveal: () => Promise<string>;
    }
);

type RevealRequest =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "error"; error: unknown };

const HIDDEN_TEXT = "•".repeat(16);

// One mask character per hidden character; a value no longer than its visible ends is fully masked.
function getMaskedText(value: string | undefined, mask: string | MaskEnds | undefined) {
  if (typeof mask === "string") {
    return mask;
  }
  if (!mask || value === undefined) {
    return HIDDEN_TEXT;
  }
  const characters = Array.from(value);
  const head = mask.head ?? 0;
  const tail = mask.tail ?? 0;
  if (head + tail >= characters.length) {
    return "*".repeat(characters.length);
  }
  return [
    ...characters.slice(0, head),
    "*".repeat(characters.length - head - tail),
    ...characters.slice(characters.length - tail),
  ].join("");
}

// Display-only masking: the toggle reveals a value already on the page, or loads it through the
// caller's `reveal` with inline loading and a retryable error. Focus stays on the toggle throughout.
export function TenonMaskedText({
  label,
  defaultRevealed = false,
  format = (text) => text,
  className,
  value,
  mask,
  reveal,
}: TenonMaskedTextProps) {
  const { t } = useTranslation(["common"]);
  const [isRevealed, setIsRevealed] = useState(defaultRevealed && value !== undefined);
  const [loaded, setLoaded] = useState<string>();
  const [request, setRequest] = useState<RevealRequest>({ status: "idle" });
  const toggle = useRef<HTMLButtonElement>(null);
  const fullValue = value ?? loaded;
  const isLoading = request.status === "loading";
  async function toggleReveal() {
    if (isLoading) {
      return;
    }
    if (isRevealed) {
      setIsRevealed(false);
      return;
    }
    if (fullValue !== undefined || !reveal) {
      setIsRevealed(true);
      return;
    }
    setRequest({ status: "loading" });
    try {
      setLoaded(await reveal());
      setIsRevealed(true);
      setRequest({ status: "idle" });
    } catch (error) {
      setRequest({ status: "error", error });
    }
  }
  return (
    <span className={cn("inline-flex min-w-0 flex-wrap items-center gap-x-1", className)}>
      <span className="min-w-0 grow">
        {isRevealed && fullValue !== undefined ? format(fullValue) : getMaskedText(value, mask)}
      </span>
      <Button
        ref={toggle}
        type="button"
        variant="ghost"
        size="icon-sm"
        // Negative margins keep the 20px text line, as the copy button does.
        className="-my-1 pointer-coarse:-my-3"
        // The name alone states the action, so screen readers hear no pressed state beside it.
        aria-label={t(isRevealed ? "masked.hide" : "masked.show", { label })}
        // Stays focusable while loading, so keyboard and screen-reader users keep their place.
        aria-disabled={isLoading || undefined}
        onClick={() => void toggleReveal()}
      >
        {isRevealed ? <RiEyeOffLine aria-hidden="true" /> : <RiEyeLine aria-hidden="true" />}
      </Button>
      {isLoading && <Loading delay={0} label={t("masked.loading")} className="text-sm" />}
      {request.status === "error" && (
        <span role="alert" className="basis-full text-sm text-tn-error-fg">
          {t("masked.error")}{" "}
          <Button
            type="button"
            variant="link"
            className="h-auto px-0"
            onClick={() => {
              // Retry unmounts with the error, so focus returns to the toggle first.
              toggle.current?.focus();
              void toggleReveal();
            }}
          >
            {t("navigation.retry")}
          </Button>
          <ErrorReference error={request.error} />
        </span>
      )}
    </span>
  );
}
