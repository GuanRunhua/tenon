import { RiArrowLeftLine, RiArrowRightSLine } from "@remixicon/react";
import type { RemixiconComponentType } from "@remixicon/react";
import { Link } from "@tanstack/react-router";
import type { LinkOptions } from "@tanstack/react-router";
import { cn } from "cn";
import { Fragment, useLayoutEffect, useRef, useState } from "react";
import type { ReactNode } from "react";

import { Button } from "#/components/ui/button.tsx";

// Below this card width the sections become a list that opens one section at a time.
const COMPACT_WIDTH = 768;

export type TenonSettingsSection<Key extends string> = {
  key: Key;
  label: string;
  // Shown under the label in the compact list.
  description: string;
  icon: RemixiconComponentType;
  // The card fills the page so only the section's own list scrolls; the page also sets
  // PageContainer's `content.fill` while this section is selected.
  fill?: boolean;
  content: ReactNode | ((context: { isCompact: boolean }) => ReactNode);
};

type TenonSettingsSectionsProps<Key extends string> = {
  sections: readonly TenonSettingsSection<Key>[];
  // The page's own validated search parameter. Without one, the first section shows when wide and
  // the list alone when compact.
  value: Key | undefined;
  // A section's link, or the list's for `undefined`, built with `linkOptions` so that it changes
  // only the page's parameter on its own route.
  getLink: (key: Key | undefined) => LinkOptions;
  // The navigation's accessible name.
  label: string;
  // The compact back button's text, usually the page title.
  backLabel: string;
};

// A settings page body: one card with the section navigation beside the selected section, or, in a
// narrow card, the list and then the opened section under a back button. Sections are real links,
// so refresh, history and new tabs keep the selection.
export function TenonSettingsSections<Key extends string>({
  sections,
  value,
  getLink,
  label,
  backLabel,
}: TenonSettingsSectionsProps<Key>) {
  const root = useRef<HTMLDivElement>(null);
  const [isCompact, setIsCompact] = useState(false);
  // Measure before paint so narrow screens never flash the desktop grid.
  useLayoutEffect(() => {
    const node = root.current;
    if (!node) {
      return;
    }
    const measure = () => setIsCompact(node.getBoundingClientRect().width < COMPACT_WIDTH);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  const selected = sections.find((section) => section.key === value) ?? sections[0];
  if (!selected) {
    throw new Error("TenonSettingsSections requires at least one section");
  }
  const isFill = selected.fill ?? false;
  return (
    <div
      ref={root}
      className={cn(
        "w-full rounded-xl border bg-card p-5 sm:p-8",
        isFill && "flex min-h-0 grow basis-0 flex-col overflow-hidden",
      )}
    >
      <div
        className={cn(
          isFill && "flex min-h-0 flex-1 flex-col",
          !isCompact && "grid grid-cols-[232px_minmax(0,1fr)]",
        )}
      >
        <nav
          aria-label={label}
          hidden={isCompact && value !== undefined}
          className={cn(!isCompact && "border-r pr-5", !isCompact && !isFill && "min-h-80")}
        >
          {sections.map(({ key, label: sectionLabel, description, icon: Icon }) => (
            <Link
              key={key}
              {...getLink(key)}
              aria-current={!isCompact && selected.key === key ? "page" : undefined}
              className={cn(
                "mb-1 flex items-center gap-3 rounded-md px-3 py-3 text-sm transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring",
                !isCompact && selected.key === key && "bg-primary/10 font-medium text-primary",
                isCompact && "border-b py-5",
              )}
            >
              <Icon aria-hidden="true" className="size-5 shrink-0" />
              <span className="min-w-0 flex-1">
                {sectionLabel}
                {isCompact && (
                  <span className="mt-1 block text-xs font-normal text-muted-foreground">
                    {description}
                  </span>
                )}
              </span>
              {isCompact && <RiArrowRightSLine aria-hidden="true" className="size-4" />}
            </Link>
          ))}
        </nav>
        <div
          hidden={isCompact && value === undefined}
          className={cn("min-w-0", isFill && "flex min-h-0 flex-1 flex-col", !isCompact && "pl-8")}
        >
          {isCompact && (
            <Button
              nativeButton={false}
              variant="ghost"
              className="mb-5 -ml-3 shrink-0 self-start"
              render={<Link {...getLink(undefined)} />}
            >
              <RiArrowLeftLine aria-hidden="true" />
              {backLabel}
            </Button>
          )}
          {/* Keyed by section, so the shown section keeps its state across layout changes and a
              different section starts fresh. */}
          <Fragment key={selected.key}>
            {typeof selected.content === "function"
              ? selected.content({ isCompact })
              : selected.content}
          </Fragment>
        </div>
      </div>
    </div>
  );
}
