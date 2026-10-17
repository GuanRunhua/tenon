import { cn } from "cn";
import { useId } from "react";
import type { ReactNode } from "react";

type DemoBlockProps = {
  title: string;
  description?: ReactNode;
  // Controls that change the examples, shown above them.
  tools?: ReactNode;
  className?: string;
  children: ReactNode;
};

// One titled Demo card: what its examples show, their controls and the examples.
export function DemoBlock({ title, description, tools, className, children }: DemoBlockProps) {
  const id = useId();
  return (
    <section
      aria-labelledby={id}
      className={cn("min-w-0 rounded-xl border bg-card p-5 sm:p-6", className)}
    >
      <h2 id={id} className="text-lg font-semibold">
        {title}
      </h2>
      {description !== undefined && (
        // 65ch of 14px Geist runs past 90 characters; 32rem keeps about 70.
        <p className="mt-1 max-w-lg text-sm text-muted-foreground">{description}</p>
      )}
      {tools !== undefined && (
        <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2">{tools}</div>
      )}
      <div className="mt-5">{children}</div>
    </section>
  );
}
