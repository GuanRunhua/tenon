import { Fragment } from "react";

import type { TreeSelectDisplay } from "../../types/tenon-tree-select.types.ts";

type TreeSelectPathProps = {
  id?: string;
  // From the top level down to the selected node.
  path: readonly { key: string; title: string }[];
  display: TreeSelectDisplay;
};

// The selected node on one line: its ancestors, which truncate first, then its name. The full
// path shows on hover.
export function TreeSelectPath({ id, path, display }: TreeSelectPathProps) {
  const ancestors = display === "path" ? path.slice(0, -1) : [];
  return (
    <span
      id={id}
      className="flex min-w-0 whitespace-nowrap"
      title={path.map(({ title }) => title).join(" / ")}
    >
      {ancestors.length > 0 && (
        <>
          {/* A huge shrink factor gives every lack of space to the ancestors before the name. */}
          <span className="min-w-0 shrink-[100000] truncate">
            {ancestors.map(({ key, title }, index) => (
              <Fragment key={key}>
                {index > 0 && <span className="text-muted-foreground"> / </span>}
                {title}
              </Fragment>
            ))}
          </span>
          {/* No-break spaces, since a flex item drops spaces at its edges. */}
          <span className="shrink-0 text-muted-foreground">{"\u00a0/\u00a0"}</span>
        </>
      )}
      <span className="min-w-0 truncate">{path.at(-1)?.title}</span>
    </span>
  );
}
