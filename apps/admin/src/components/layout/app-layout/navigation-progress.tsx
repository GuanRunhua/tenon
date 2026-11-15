import { useRouterState } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

// Quick navigations finish before this, so they show no bar and cause no flicker.
const SHOW_AFTER_MS = 300;

// A thin bar across the top of the content area while a navigation runs longer than 300ms. With
// reduced motion it stays still.
export function NavigationProgress() {
  const { t } = useTranslation(["common"]);
  const isNavigating = useRouterState({ select: (state) => state.status === "pending" });
  const [hasDelayPassed, setHasDelayPassed] = useState(false);
  useEffect(() => {
    if (!isNavigating) {
      return;
    }
    const timer = window.setTimeout(() => setHasDelayPassed(true), SHOW_AFTER_MS);
    return () => {
      window.clearTimeout(timer);
      setHasDelayPassed(false);
    };
  }, [isNavigating]);
  if (!isNavigating || !hasDelayPassed) {
    return null;
  }
  // An indeterminate native progress element announces the wait; the bar beside it is its visual.
  return (
    <div className="pointer-events-none absolute inset-x-0 top-0 z-(--tn-z-sidebar) h-0.5 overflow-hidden">
      <progress aria-label={t("navigation.loading")} className="sr-only" />
      <div
        aria-hidden="true"
        className="h-full w-1/3 animate-tn-navigation-progress rounded-r-full bg-tn-brand-solid motion-reduce:w-full motion-reduce:animate-none"
      />
    </div>
  );
}
