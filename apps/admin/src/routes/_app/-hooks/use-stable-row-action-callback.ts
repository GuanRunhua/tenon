import { useCallback, useLayoutEffect, useRef } from "react";

// Stable cell callbacks forward to the latest committed handler without remounting row menus.
export function useStableRowActionCallback<Arguments extends unknown[], Result>(
  handler: (...arguments_: Arguments) => Result,
) {
  const current = useRef(handler);
  useLayoutEffect(() => {
    current.current = handler;
  }, [handler]);
  return useCallback((...arguments_: Arguments) => current.current(...arguments_), []);
}
