import type { ReactNode } from "react";

import { findSearchMatches } from "../../utils/select-option.util.ts";

// A menu row's text with each occurrence of the search wrapped in a yellow `<mark>`, under the rule
// static search filters by. The marks hold the matched text itself, so the row's text, and with it
// the option's accessible name, stays the same; text without a match renders unchanged.
export function SelectMatchHighlight({ text, search }: { text: string; search: string }) {
  const matches = findSearchMatches(text, search);
  if (matches.length === 0) {
    return text;
  }
  const parts: ReactNode[] = [];
  let end = 0;
  for (const match of matches) {
    if (match.start > end) {
      parts.push(text.slice(end, match.start));
    }
    parts.push(
      <mark key={match.start} className="tenon-form-select-match">
        {text.slice(match.start, match.end)}
      </mark>,
    );
    end = match.end;
  }
  if (end < text.length) {
    parts.push(text.slice(end));
  }
  // One span keeps the parts a single run of text inside the row's flex layout, whose gap would
  // otherwise separate each mark from the letters around it.
  return <span>{parts}</span>;
}
