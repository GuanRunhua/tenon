import { createContext, useContext } from "react";

// What a header cell gives its quick filter button: its place in the header's roving focus and
// the column's key line. Outside a header both stay unset, leaving the native order.
export const HeaderFilterContext = createContext<{ tabIndex?: number; keyHint?: string }>({});

export function useHeaderFilter() {
  return useContext(HeaderFilterContext);
}
