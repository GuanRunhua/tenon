import { useId } from "react";
import type { ReactNode } from "react";

type WidthFrameProps = { title: string; widthPx: number; children: ReactNode };

// A titled row holding a container of an exact width, so a block's layout depends on that width
// rather than the window's. The dashed outline marks the width without changing it; a frame wider
// than the page scrolls inside its row.
export function WidthFrame({ title, widthPx, children }: WidthFrameProps) {
  const id = useId();
  return (
    <div className="grid min-w-0 content-start gap-2">
      <h3 id={id} className="text-xs font-medium text-muted-foreground">
        {title}
      </h3>
      <div
        role="region"
        aria-labelledby={id}
        tabIndex={0}
        className="overflow-x-auto p-2 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
      >
        <div
          className="rounded-xs outline-1 outline-offset-4 outline-border outline-dashed"
          style={{ width: widthPx }}
        >
          {children}
        </div>
      </div>
    </div>
  );
}
