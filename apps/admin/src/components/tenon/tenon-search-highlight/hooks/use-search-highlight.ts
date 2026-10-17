import { createContext, useContext } from "react";

export const SearchHighlightContext = createContext<
  | {
      keyword: string;
      searchKeys: readonly string[];
    }
  | undefined
>(undefined);

// The composite supplies the committed keyword; custom cells outside it remain plain.
export function useSearchHighlight() {
  return useContext(SearchHighlightContext);
}
