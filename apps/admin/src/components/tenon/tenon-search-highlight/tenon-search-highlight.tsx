import { Fragment } from "react";

import { splitHighlight } from "#/lib/utils/search-highlight.util.ts";

import { useSearchHighlight } from "./hooks/use-search-highlight.ts";

type TenonSearchHighlightProps = { text: string };

// Keep the original text and literal matches; system colours make marks visible in forced-colours mode.
export function TenonSearchHighlight({ text }: TenonSearchHighlightProps) {
  const context = useSearchHighlight();
  return splitHighlight(text, context?.keyword ?? "").map((segment) =>
    segment.highlight ? (
      <mark
        key={segment.start}
        className="rounded-[min(2px,var(--radius))] bg-tn-brand-selected text-inherit forced-colors:bg-[Highlight] forced-colors:text-[HighlightText] forced-colors:forced-color-adjust-none"
      >
        {segment.text}
      </mark>
    ) : (
      <Fragment key={segment.start}>{segment.text}</Fragment>
    ),
  );
}
