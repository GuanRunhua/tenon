import type { SyntheticEvent } from "react";

// A workflow owns only its own Form's submit/reset, from the capture phase. A portalled descendant
// form keeps its events, a caller's cancellation skips the owned operation, and an owned event never
// reaches FormScope's raw native one.
export function runOwnedFormEvent<Event extends SyntheticEvent<HTMLFormElement>>(
  event: Event,
  callerHandler: ((event: Event) => void) | undefined,
  operation: () => void,
): void {
  callerHandler?.(event);
  if (event.target !== event.currentTarget) {
    return;
  }
  const isCancelled = event.defaultPrevented;
  event.preventDefault();
  event.stopPropagation();
  if (!isCancelled) {
    operation();
  }
}
