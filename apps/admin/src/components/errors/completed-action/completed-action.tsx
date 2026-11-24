import { RiCheckLine, RiErrorWarningLine, RiLoader4Line } from "@remixicon/react";
import { cn } from "cn";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { Button } from "#/components/ui/button.tsx";
import { useReportGuestCompletion } from "#/hooks/use-guest-completion.ts";

type CompletedActionProps = {
  // The page's h1 for the completed write, such as "Signed in".
  title: string;
  // What the write has already done, in order, such as "Password verified".
  steps: string[];
  // Where the page is going, shown as the last step while it opens.
  description: string;
  // Replaces the last step, with Continue, once the transition settled without leaving the page.
  failedDescription: string;
  // The write's own transition to the next page is still running.
  isPending: boolean;
  onContinue: () => Promise<void>;
};

const STEP_CLASS =
  "flex min-h-12 items-center gap-3 border-t px-3.5 py-2 first:border-t-0 animate-in fade-in slide-in-from-bottom-2 duration-300 fill-mode-both motion-reduce:animate-none";
const STEP_ICON_CLASS = "grid size-5.5 shrink-0 place-items-center rounded-full";
// The steps enter one after another, and each check reveals just after its step.
const STEP_STAGGER = 120;
const CHECK_DELAY = 150;

// Once a write succeeds, recovery can repeat only the page transition, never the original mutation.
export function CompletedAction({
  title,
  steps,
  description,
  failedDescription,
  isPending,
  onContinue,
}: CompletedActionProps) {
  const { t } = useTranslation(["common"]);
  const [isContinuing, setIsContinuing] = useState(false);
  const continueButton = useRef<HTMLButtonElement>(null);
  useReportGuestCompletion(isPending ? "opening" : "failed");
  // The form and its focused submit button are gone; keyboard focus moves to Continue once it shows.
  useEffect(() => {
    if (!isPending) {
      continueButton.current?.focus();
    }
  }, [isPending]);
  // A failed retry leaves the failure text and Continue for another try.
  async function continueToPage() {
    setIsContinuing(true);
    await onContinue().catch(() => undefined);
    setIsContinuing(false);
  }
  return (
    <div className="flex flex-col gap-6">
      <h1 className="page-heading text-2xl font-semibold">{title}</h1>
      <ul className="rounded-lg border">
        {steps.map((step, index) => (
          <li
            key={step}
            className={STEP_CLASS}
            style={{ animationDelay: `${index * STEP_STAGGER}ms` }}
          >
            <span className={cn(STEP_ICON_CLASS, "bg-tn-success-solid text-tn-success-on-solid")}>
              <RiCheckLine
                aria-hidden="true"
                className="size-3.5 animate-tn-check-reveal motion-reduce:animate-none"
                style={{ animationDelay: `${index * STEP_STAGGER + CHECK_DELAY}ms` }}
              />
            </span>
            {step}
          </li>
        ))}
        <li
          className={cn(STEP_CLASS, "font-medium")}
          style={{ animationDelay: `${steps.length * STEP_STAGGER}ms` }}
        >
          {isPending ? (
            <RiLoader4Line
              aria-hidden="true"
              className="size-5.5 shrink-0 animate-spin p-0.5 text-muted-foreground motion-reduce:animate-none"
            />
          ) : (
            <span className={cn(STEP_ICON_CLASS, "bg-tn-warning-solid text-tn-warning-on-solid")}>
              <RiErrorWarningLine aria-hidden="true" className="size-3.5" />
            </span>
          )}
          <output>{isPending ? description : failedDescription}</output>
        </li>
      </ul>
      {!isPending && (
        <Button
          ref={continueButton}
          type="button"
          // The guest card's controls are 40px tall.
          className="h-10 w-full"
          focusableWhenDisabled
          disabled={isContinuing}
          aria-busy={isContinuing}
          onClick={() => void continueToPage()}
        >
          {isContinuing && (
            <RiLoader4Line aria-hidden="true" className="animate-spin motion-reduce:animate-none" />
          )}
          {t("navigation.continue")}
        </Button>
      )}
    </div>
  );
}
