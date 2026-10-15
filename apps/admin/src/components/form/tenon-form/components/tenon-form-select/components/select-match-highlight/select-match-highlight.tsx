import { Fragment } from "react";

import { splitHighlight } from "#/lib/utils/search-highlight.util.ts";

// A menu row's text with each case-insensitive occurrence of the list's (already trimmed) search
// wrapped in a yellow `<mark>`, the rule table search highlights by. The marks hold the matched text
// itself, so the row's text, and with it the option's accessible name, stays the same; text without
// a match renders unchanged.
export function SelectMatchHighlight({ text, search }: { text: string; search: string }) {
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
          <mark key={segment.start} className="tenon-form-select-match">
            {segment.text}
          </mark>
        ) : (
          <Fragment key={segment.start}>{segment.text}</Fragment>
        ),
      )}
    </span>
  );
}
