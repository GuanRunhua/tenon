import { Fragment } from "react";

import { splitHighlight } from "#/lib/utils/search-highlight.util.ts";

// Select and tree text marks each case-insensitive match of the trimmed search in yellow.
// Marks keep the original text and the row's accessible name; unmatched text renders unchanged.
export function TenonMatchHighlight({ text, search }: { text: string; search: string }) {
  const segments = splitHighlight(text, search);
  if (!segments.some((segment) => segment.highlight)) {
    return text;
  }
  // One span keeps the parts a single run of text inside the row's flex layout, whose gap would
  // otherwise separate each mark from the letters around it.
  return (
    <span>
      {segments.map((segment) =>
        segment.highlight ? (
          <mark key={segment.start} className="tenon-match-highlight">
            {segment.text}
          </mark>
        ) : (
          <Fragment key={segment.start}>{segment.text}</Fragment>
        ),
      )}
    </span>
  );
}
