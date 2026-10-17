import { useEffect, useState } from "react";
import type { UIEvent } from "react";

import { SELECT_NEXT_PAGE_THRESHOLD_PX } from "../constants/tenon-form-select.constants.ts";

// Loads the next page when the scrolling list's rows end within reach: scrolled near the bottom,
// or too few rows to scroll at all. The list element takes setListElement as its ref callback and
// handleListScroll as its scroll handler.
export function useNextPageTrigger(loadNextPage: (() => void) | undefined) {
  const [listElement, setListElement] = useState<HTMLElement | null>(null);
  function loadNearEnd(element: HTMLElement) {
    if (!loadNextPage) {
      return;
    }
    const remaining = element.scrollHeight - element.scrollTop - element.clientHeight;
    if (remaining <= SELECT_NEXT_PAGE_THRESHOLD_PX) {
      loadNextPage();
    }
  }
  // Each render can change the rows or allow the next page, so the list's reach is checked again;
  // loadNextPage is absent while a page is in flight, failed or the last one.
  useEffect(() => {
    if (listElement) {
      loadNearEnd(listElement);
    }
  });
  return {
    setListElement,
    handleListScroll: (event: UIEvent<HTMLElement>) => loadNearEnd(event.currentTarget),
  };
}
