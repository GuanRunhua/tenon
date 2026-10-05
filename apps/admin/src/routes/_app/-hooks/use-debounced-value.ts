import { useEffect, useState } from "react";
// Text-driven navigation waits until typing pauses; unmount and navigation retire its timer.
export function useDebouncedValue<Value>(value: Value) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), 300);
    return () => clearTimeout(timer);
  }, [value]);
  return debounced;
}
