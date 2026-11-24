import { createContext, useContext, useEffect } from "react";

// A completed guest write either waits for its next page or has failed to open it.
export type GuestCompletion = "opening" | "failed";

// GuestLayout passes its setter so the brand panel can decorate a completed write; elsewhere nothing listens.
export const GuestCompletionContext = createContext<
  (completion: GuestCompletion | undefined) => void
>(() => undefined);

// Reports a completed write's state for as long as its result shows.
export function useReportGuestCompletion(completion: GuestCompletion) {
  const report = useContext(GuestCompletionContext);
  useEffect(() => {
    report(completion);
    return () => report(undefined);
  }, [report, completion]);
}
