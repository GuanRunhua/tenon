import { RiArrowDownSLine } from "@remixicon/react";
import { cn } from "cn";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import { TenonCopyButton } from "#/components/tenon/tenon-copy-button/tenon-copy-button.tsx";
import { TenonValue } from "#/components/tenon/tenon-value/tenon-value.tsx";
import { Button } from "#/components/ui/button.tsx";

type TenonJsonViewerProps = (
  | { value: unknown; text?: never }
  // JSON text; text that does not parse to an object or array shows as plain text.
  | { text: string; value?: never }
) & {
  // Containers open to this depth until the reader folds them; 0 starts folded.
  defaultExpandDepth?: number;
  // Taller content scrolls inside the viewer, a CSS length.
  maxHeight?: string;
  // `auto` renders a short scalar or an empty container inline; `never` always uses the block viewer.
  inline?: "auto" | "never";
  // Names the scroll region and the copied value.
  label?: string;
};

type Container = { path: string; depth: number };
// Fold state: a base rule for every container, plus the reader's own toggles by path.
type FoldState = { base: "default" | "all" | "none"; toggled: ReadonlyMap<string, boolean> };

const INLINE_MAX_LENGTH = 48;
const INLINE_CODE = "rounded-sm bg-muted px-1.5 py-px font-mono text-xs wrap-anywhere";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

// The entries a container shows: array items by index, object members by key.
function getEntries(value: unknown): [string | number, unknown][] | undefined {
  if (Array.isArray(value)) {
    return value.map((item: unknown, index) => [index, item]);
  }
  return isRecord(value) ? Object.entries(value) : undefined;
}

// Short scalars and empty containers read inline; anything nested or long needs the block viewer.
function isInlineJson(value: unknown) {
  const entries = getEntries(value);
  if (entries) {
    return entries.length === 0;
  }
  return (JSON.stringify(value)?.length ?? 0) <= INLINE_MAX_LENGTH;
}

// The value as JSON shows it, so the tree matches what Copy writes: dates become strings and
// undefined members disappear.
function toJson(value: unknown): unknown {
  const text = JSON.stringify(value);
  return text === undefined ? null : JSON.parse(text);
}

// JSON text parses to a tree only when it holds an object or an array.
function parseJsonText(text: string): { value: unknown } | undefined {
  try {
    const value: unknown = JSON.parse(text);
    return getEntries(value) ? { value } : undefined;
  } catch {
    return undefined;
  }
}

// A JSON Pointer segment, so keys that contain dots or slashes stay distinct.
function getChildPath(path: string, key: string | number) {
  return `${path}/${String(key).replaceAll("~", "~0").replaceAll("/", "~1")}`;
}

// Every non-empty container with its JSON Pointer path.
function listContainers(value: unknown, path = "", depth = 0, out: Container[] = []) {
  const entries = getEntries(value);
  if (entries?.length) {
    out.push({ path, depth });
    for (const [key, child] of entries) {
      listContainers(child, getChildPath(path, key), depth + 1, out);
    }
  }
  return out;
}

function JsonScalar({ value }: { value: unknown }) {
  if (value === null) {
    return <span className="text-(--json-null) italic">null</span>;
  }
  if (typeof value === "string") {
    return <span className="text-(--json-string)">{JSON.stringify(value)}</span>;
  }
  if (typeof value === "number") {
    return <span className="text-(--json-number)">{String(value)}</span>;
  }
  return <span className="text-(--json-boolean)">{JSON.stringify(value)}</span>;
}

type JsonNodeProps = {
  name?: string | number;
  value: unknown;
  path: string;
  depth: number;
  isLast: boolean;
  isOpen: (container: Container) => boolean;
  onToggle: (container: Container) => void;
};

// One member and, while open, its children: a fold toggle in the gutter, then key, value and comma.
function JsonNode({ name, value, path, depth, isLast, isOpen, onToggle }: JsonNodeProps) {
  const { t } = useTranslation(["common"]);
  const comma = isLast ? null : <span className="text-muted-foreground">,</span>;
  // Array items show no index, so the expanded tree reads exactly like the JSON that Copy writes.
  const key =
    typeof name === "string" ? (
      <>
        <span className="text-(--json-key)">{JSON.stringify(name)}</span>
        <span className="text-muted-foreground">: </span>
      </>
    ) : null;
  const row = "flex min-w-max items-start";
  const indent = { paddingLeft: `${depth * 1.25}rem` };
  const gutter = "flex w-5 shrink-0 justify-center pointer-coarse:w-11";
  const entries = getEntries(value);
  if (!entries) {
    return (
      <div className={row} style={indent}>
        <span className={gutter} />
        <span>
          {key}
          <JsonScalar value={value} />
          {comma}
        </span>
      </div>
    );
  }
  const [open, close] = Array.isArray(value) ? ["[", "]"] : ["{", "}"];
  if (!entries.length) {
    return (
      <div className={row} style={indent}>
        <span className={gutter} />
        <span>
          {key}
          <span className="text-muted-foreground">
            {open}
            {close}
          </span>
          {comma}
        </span>
      </div>
    );
  }
  const container = { path, depth };
  const expanded = isOpen(container);
  const count = t(Array.isArray(value) ? "common:json.items" : "common:json.keys", {
    count: entries.length,
  });
  return (
    <>
      <div
        className={cn(row, "pointer-coarse:min-h-11 pointer-coarse:items-center")}
        style={indent}
      >
        <span className={gutter}>
          <button
            type="button"
            aria-expanded={expanded}
            aria-label={name === undefined ? t("common:json.root") : String(name)}
            className={cn(
              "mt-px grid size-4.5 place-items-center rounded-sm text-muted-foreground hover:bg-muted hover:text-foreground",
              "focus-visible:outline-2 focus-visible:outline-ring pointer-coarse:mt-0 pointer-coarse:size-11",
            )}
            onClick={() => onToggle(container)}
          >
            <RiArrowDownSLine
              aria-hidden="true"
              className={cn(
                "size-3.5 transition-[rotate] duration-(--tn-duration-disclosure) motion-reduce:transition-none",
                !expanded && "-rotate-90",
              )}
            />
          </button>
        </span>
        <span>
          {key}
          <span className="text-muted-foreground">{open}</span>
          {!expanded && (
            <>
              <span className="text-muted-foreground">…{close}</span>
              {comma}
              <span className="ml-1 text-muted-foreground">{count}</span>
            </>
          )}
        </span>
      </div>
      {expanded && (
        <>
          {entries.map(([childKey, child], index) => (
            <JsonNode
              key={childKey}
              name={childKey}
              value={child}
              path={getChildPath(path, childKey)}
              depth={depth + 1}
              isLast={index === entries.length - 1}
              isOpen={isOpen}
              onToggle={onToggle}
            />
          ))}
          <div className={row} style={indent}>
            <span className={gutter} />
            <span>
              <span className="text-muted-foreground">{close}</span>
              {comma}
            </span>
          </div>
        </>
      )}
    </>
  );
}

// Read-only JSON: short values inline, structures as a folding tree with syntax colours, a summary,
// expand or collapse all and copy, scrolling past `maxHeight` with a fade while more remains.
export function TenonJsonViewer({
  defaultExpandDepth = 2,
  maxHeight = "20rem",
  inline = "auto",
  label,
  ...source
}: TenonJsonViewerProps) {
  const { t } = useTranslation(["common"]);
  const [fold, setFold] = useState<FoldState>({ base: "default", toggled: new Map() });
  const [fallbackSlot, setFallbackSlot] = useState<HTMLDivElement | null>(null);
  const parsed = useMemo(
    () =>
      source.text === undefined ? { value: toJson(source.value) } : parseJsonText(source.text),
    [source.text, source.value],
  );
  const containers = useMemo(() => (parsed ? listContainers(parsed.value) : []), [parsed]);
  const name = label ?? t("common:json.value");

  if (parsed && inline === "auto" && isInlineJson(parsed.value)) {
    // An empty value reads as TenonValue's em dash.
    if (parsed.value === null) {
      return <TenonValue value={null} />;
    }
    return (
      <code className={INLINE_CODE}>
        {getEntries(parsed.value) ? (
          <span className="text-muted-foreground">{Array.isArray(parsed.value) ? "[]" : "{}"}</span>
        ) : (
          <JsonScalar value={parsed.value} />
        )}
      </code>
    );
  }

  function isOpen({ path, depth }: Container) {
    return (
      fold.toggled.get(path) ??
      (fold.base === "all" || (fold.base === "default" && depth < defaultExpandDepth))
    );
  }
  function toggle(container: Container) {
    setFold((current) => ({
      ...current,
      toggled: new Map(current.toggled).set(container.path, !isOpen(container)),
    }));
  }
  const isAllOpen = containers.every(isOpen);
  const entries = parsed ? getEntries(parsed.value) : undefined;
  let summary = t("common:json.text");
  if (entries) {
    summary = t(Array.isArray(parsed?.value) ? "common:json.array" : "common:json.object", {
      count: entries.length,
    });
  } else if (parsed) {
    summary = t("common:json.value");
  }
  const scroller =
    "tenon-json-viewer-scroll overflow-auto font-mono text-xs/5 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring";

  return (
    <div className="min-w-0 rounded-lg border bg-card">
      {/* On coarse pointers the row holds the copy button's 44px target, clear of Expand all. */}
      <div className="flex min-h-9 items-center gap-1 border-b py-0.5 pr-1 pl-3 text-xs text-muted-foreground pointer-coarse:min-h-tn-touch pointer-coarse:gap-[calc((var(--spacing-tn-touch)-1.75rem)/2)] pointer-coarse:pr-2">
        <span className="mr-auto min-w-0 truncate">{summary}</span>
        {containers.length > 1 && (
          <Button
            type="button"
            variant="ghost"
            size="xs"
            onClick={() => setFold({ base: isAllOpen ? "none" : "all", toggled: new Map() })}
          >
            {t(isAllOpen ? "common:json.collapseAll" : "common:json.expandAll")}
          </Button>
        )}
        <TenonCopyButton
          value={parsed ? JSON.stringify(parsed.value, null, 2) : (source.text ?? "")}
          label={name}
          fallbackContainer={fallbackSlot}
        />
      </div>
      <div ref={setFallbackSlot} className="px-3 py-2 empty:hidden" />
      {parsed ? (
        // The scroll region takes keyboard focus so long content scrolls without a pointer.
        <div
          role="group"
          aria-label={name}
          tabIndex={0}
          className={cn(scroller, "py-2 pr-3 pl-1")}
          style={{ maxHeight }}
        >
          <JsonNode
            value={parsed.value}
            path=""
            depth={0}
            isLast
            isOpen={isOpen}
            onToggle={toggle}
          />
        </div>
      ) : (
        <pre
          role="group"
          aria-label={name}
          tabIndex={0}
          className={cn(scroller, "m-0 px-3 py-2 wrap-anywhere whitespace-pre-wrap")}
          style={{ maxHeight }}
        >
          {source.text}
        </pre>
      )}
    </div>
  );
}
