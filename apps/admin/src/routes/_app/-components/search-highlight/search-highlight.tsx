import { Fragment } from "react";

import { useSearchHighlight } from "#/routes/_app/-hooks/use-search-highlight.ts";
import { splitHighlight } from "#/routes/_app/-utils/search-highlight.util.ts";

type SearchHighlightProps = { text: string };

// Keep the original text and literal matches; system colours make marks visible in forced-colours mode.
export function SearchHighlight({ text }: SearchHighlightProps) {
  const context = useSearchHighlight();
  return splitHighlight(text, context?.keyword ?? "").map((segment) =>
    segment.highlight ? (
      <mark
        key={segment.start}
        className="rounded-[min(2px,var(--radius))] bg-brand-soft text-inherit forced-colors:bg-[Highlight] forced-colors:text-[HighlightText] forced-colors:forced-color-adjust-none"
      >
        {segment.text}
      </mark>
    ) : (
      <Fragment key={segment.start}>{segment.text}</Fragment>
    ),
  );
}
