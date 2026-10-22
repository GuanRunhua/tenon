import { useId } from "react";
import type { ReactNode } from "react";

type ChartCardProps = {
  title: string;
  description?: string;
  // Controls that change this chart, beside its title.
  tools?: ReactNode;
  children: ReactNode;
};

// One chart with its heading. Headers share a minimum height so charts in a row line up.
export function ChartCard({ title, description, tools, children }: ChartCardProps) {
  const id = useId();
  return (
    <section
      aria-labelledby={id}
      className="grid min-w-0 content-start gap-3 rounded-xl border bg-card p-4 pb-3"
    >
      <div className="flex min-h-15 flex-wrap content-start items-center justify-between gap-x-3 gap-y-1">
        <h3 id={id} className="text-sm font-medium">
          {title}
        </h3>
        {tools}
        {description && <p className="basis-full text-xs text-muted-foreground">{description}</p>}
      </div>
      {children}
    </section>
  );
}
