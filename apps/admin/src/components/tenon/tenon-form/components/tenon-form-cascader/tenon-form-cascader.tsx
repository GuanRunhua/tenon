import { RiArrowDownSLine, RiArrowRightSLine, RiCloseLine } from "@remixicon/react";
import { Fragment, useId, useLayoutEffect, useRef } from "react";
import type { FocusEvent, KeyboardEvent } from "react";
import { useTranslation } from "react-i18next";

import { Button } from "#/components/ui/button.tsx";
import { Checkbox } from "#/components/ui/checkbox.tsx";
import { Input } from "#/components/ui/input.tsx";
import { Popover, PopoverContent, PopoverTrigger } from "#/components/ui/popover.tsx";

import { useTenonFormInteraction } from "../../hooks/use-tenon-form-scope.ts";
import type { CascaderFieldName } from "../../types/tenon-form-cascader.types.ts";
import type { TenonFormFieldBinding } from "../../types/tenon-form-fields.types.ts";
import type { TenonControlAssociations } from "../tenon-form-field/tenon-form-field.tsx";
import { TenonFormValueSymbol } from "../tenon-form-value-symbol/tenon-form-value-symbol.tsx";
import { useCascaderView } from "./hooks/use-cascader-view.ts";
import type { CascaderViewBinding } from "./hooks/use-cascader-view.ts";
import {
  getCascaderBranchState,
  getCascaderSelection,
  removeCascaderValue,
  repairCascaderBrowsePath,
  searchCascader,
  toggleCascaderBranch,
  toggleCascaderLeaf,
} from "./utils/cascader-core.util.ts";
import type {
  CascaderIndex,
  CascaderPrimitive,
  CascaderSelection,
  IndexedCascaderNode,
  CascaderEdit,
} from "./utils/cascader-core.util.ts";
import { getCascaderOfferedValues, isCascaderFieldValue } from "./utils/cascader-value.util.ts";

type Common = {
  store: object;
  name: string;
  field?: CascaderViewBinding;
  index: CascaderIndex;
  controlProps?: TenonControlAssociations;
  showSearch?: boolean;
  readOnly?: boolean;
  disabled?: boolean;
  allowClear?: boolean;
  maxSelected?: number;
  maxTagCount?: number;
  onBlur?: () => void;
};
type Props = Common &
  (
    | {
        multiple: true;
        value: readonly CascaderPrimitive[] | null | undefined;
        onChange?: (value: CascaderPrimitive[]) => void;
      }
    | {
        multiple?: false;
        value: CascaderPrimitive | null | undefined;
        onChange?: (value: CascaderPrimitive | null) => void;
      }
  );
function rawText(value: CascaderPrimitive) {
  return value === "" ? '""' : String(value);
}
function key(value: CascaderPrimitive) {
  return `${typeof value}:${String(value)}`;
}
function Path({ node }: { node: IndexedCascaderNode }) {
  return (
    <>
      {node.path.map((part, i) => (
        <Fragment key={key(part.value)}>
          {i > 0 && <span> / </span>}
          <span>{part.label}</span>
        </Fragment>
      ))}
    </>
  );
}
function SelectionName({ entry }: { entry: CascaderSelection }) {
  const { t } = useTranslation(["common"]);
  return (
    <>
      {entry.node ? <Path node={entry.node} /> : rawText(entry.value)}
      {entry.issue && (
        <span>
          {" "}
          ({entry.issue === "missing" ? t("form.cascader.missing") : t("form.cascader.branch")})
        </span>
      )}
    </>
  );
}
function reveal(element: HTMLElement | undefined | null) {
  element?.focus();
  element?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
}

// Installed Popover supplies the portal/close/focus primitive; columns use separate native operations.
function CascaderView(props: Props) {
  const interaction = useTenonFormInteraction();
  const {
    store,
    name,
    index,
    showSearch = true,
    readOnly = false,
    disabled: declaredDisabled = false,
    allowClear = false,
    maxTagCount = 3,
    maxSelected,
    controlProps,
    onBlur,
  } = props;
  const disabled =
    declaredDisabled ||
    !interaction.isActive ||
    (interaction.isLocked && interaction.disablesWhenLocked);
  const { t } = useTranslation(["common"]);
  const { owner, view } = useCascaderView({
    store,
    name,
    field: props.field,
    index,
    readOnly,
    disabled,
    showSearch,
  });
  const fallbackId = useId();
  const id = controlProps?.id ?? fallbackId;
  const root = useRef<HTMLDivElement>(null),
    main = useRef<HTMLButtonElement>(null),
    overflow = useRef<HTMLButtonElement>(null),
    popup = useRef<HTMLDivElement>(null),
    overflowPopup = useRef<HTMLDivElement>(null),
    input = useRef<HTMLInputElement>(null),
    control = useRef<HTMLDivElement>(null);
  const restore = useRef(true),
    focused = useRef(false),
    moveAfterRemoval = useRef<number | null>(null);
  const values = readViewValues(props.value, !!props.multiple);
  const { entries, duplicates } = getCascaderSelection(index, values);
  const visible = props.multiple ? entries.slice(0, maxTagCount) : entries;
  const folded = props.multiple ? entries.slice(maxTagCount) : [];
  const selected = new Set(values),
    query = view.query.trim(),
    results = query ? searchCascader(index, view.query) : [];
  const columns = [
    { nodes: index.roots, columnKey: "root" },
    ...view.browse.map((value) => ({
      nodes: index.byValue.get(value)?.children ?? [],
      columnKey: `branch:${key(value)}`,
    })),
  ];
  useLayoutEffect(() => {
    if (view.panel === "selection") {
      popup.current
        ?.querySelector<HTMLElement>(`[data-column="${view.browse.length}"]`)
        ?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
    }
  }, [view.panel, view.browse]);
  function inside(target: EventTarget | null) {
    return (
      target instanceof Node &&
      !![root.current, popup.current, overflowPopup.current].some((part) => part?.contains(target))
    );
  }
  function finishBlur(event: FocusEvent) {
    // Pointer focus is still on body during blur; relatedTarget already names its destination.
    if (inside(event.relatedTarget)) {
      return;
    }
    queueMicrotask(() => {
      if (focused.current && root.current?.isConnected && !inside(document.activeElement)) {
        focused.current = false;
        onBlur?.();
      }
    });
  }
  function close() {
    owner.close();
  }
  function currentSingleNode() {
    if (props.multiple) {
      return undefined;
    }
    const value = props.field ? props.field.store.get().value : props.value;
    return typeof value === "string" || typeof value === "number" || typeof value === "boolean"
      ? index.byValue.get(value)
      : undefined;
  }
  function openSelection(keyboard = false) {
    if (!interaction.canInteract() || readOnly || disabled) {
      return;
    }
    restore.current = true;
    const current = currentSingleNode();
    const path =
      !props.multiple && current
        ? repairCascaderBrowsePath(
            index,
            current.path.slice(0, -1).map((part) => part.value),
          )
        : undefined;
    owner.open("selection", keyboard, path);
  }
  function initialSelectionFocus() {
    if (showSearch && !view.keyboard) {
      return input.current;
    }
    const current = currentSingleNode();
    const selectedButton = current
      ? popup.current?.querySelector<HTMLElement>(
          `[data-node-key="${encodeURIComponent(key(current.value))}"]:not([data-config-disabled="true"])`,
        )
      : null;
    return (
      selectedButton ??
      popup.current?.querySelector<HTMLElement>('[data-node]:not([data-config-disabled="true"])') ??
      popup.current
    );
  }
  function selectionAnchor() {
    const group = control.current;
    const trigger = main.current;
    if (!group || !trigger) {
      return trigger;
    }
    return {
      contextElement: trigger,
      getBoundingClientRect() {
        const groupBounds = group.getBoundingClientRect();
        const triggerBounds = trigger.getBoundingClientRect();
        // Chips may extend above the viewport; vertical space belongs to the visible main action.
        return new DOMRect(groupBounds.x, triggerBounds.y, groupBounds.width, triggerBounds.height);
      },
    };
  }
  function finalFocus(which: "selection" | "overflow") {
    if (
      disabled ||
      (readOnly && which === "selection") ||
      !restore.current ||
      owner.getSnapshot().panel !== null
    ) {
      return false;
    }
    return which === "overflow" && overflow.current?.isConnected ? overflow.current : main.current;
  }
  // Capture handlers may replace the native value before this target handler, within one event.
  // Derive every multiple edit from the actual current field, never the rendered view projection.
  function commit(operation: (current: readonly CascaderPrimitive[]) => CascaderEdit) {
    if (!interaction.canInteract() || disabled || readOnly || !props.multiple) {
      return;
    }
    const value = props.field ? props.field.store.get().value : props.value;
    if (
      value !== null &&
      value !== undefined &&
      (!Array.isArray(value) ||
        !value.every(
          (entry) =>
            typeof entry === "string" || typeof entry === "number" || typeof entry === "boolean",
        ))
    ) {
      return;
    }
    const edit = operation(value ?? []);
    if (!edit.changed) {
      return;
    }
    const next = [...edit.values];
    owner.markOwn(next);
    props.onChange?.(next);
  }
  function choose(node: IndexedCascaderNode) {
    if (!interaction.canInteract() || disabled || readOnly || node.disabled || !node.isLeaf) {
      return;
    }
    if (props.multiple) {
      commit((current) => toggleCascaderLeaf(index, current, node.value, maxSelected));
    } else {
      owner.markOwn(node.value);
      props.onChange?.(node.value);
      close();
    }
  }
  function remove(value: CascaderPrimitive) {
    if (!interaction.canInteract() || disabled || readOnly) {
      return;
    }
    if (props.multiple) {
      commit((current) => removeCascaderValue(index, current, value));
    } else if (allowClear) {
      owner.markOwn(null);
      props.onChange?.(null);
    }
  }
  function expand(node: IndexedCascaderNode) {
    if (node.disabled || node.isLeaf) {
      return;
    }
    owner.browse(node.path.map((part) => part.value));
  }
  function focusColumn(column: number, target?: CascaderPrimitive) {
    queueMicrotask(() => {
      const rows = [
        ...(popup.current?.querySelectorAll<HTMLElement>(
          `[data-column="${column}"] [data-node]:not([data-config-disabled="true"])`,
        ) ?? []),
      ];
      reveal(
        target === undefined
          ? rows[0]
          : (rows.find((row) => row.dataset.nodeKey === encodeURIComponent(key(target))) ??
              rows[0]),
      );
    });
  }
  function browseKey(event: KeyboardEvent<HTMLElement>, node: IndexedCascaderNode, column: number) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const rows = [
        ...(popup.current?.querySelectorAll<HTMLElement>(
          `[data-column="${column}"] [data-node]:not([data-config-disabled="true"])`,
        ) ?? []),
      ];
      const current = rows.indexOf(event.currentTarget);
      reveal(rows[(current + (event.key === "ArrowDown" ? 1 : -1) + rows.length) % rows.length]);
    }
    if (event.key === "ArrowRight" && !node.isLeaf && !node.disabled) {
      event.preventDefault();
      expand(node);
      focusColumn(column + 1);
    }
    if (event.key === "ArrowLeft" && column > 0) {
      event.preventDefault();
      const parent = view.browse[column - 1];
      owner.browse(view.browse.slice(0, column - 1));
      focusColumn(column - 1, parent);
    }
    if (event.key === " " && props.multiple) {
      event.preventDefault();
      if (node.isLeaf) {
        choose(node);
      } else {
        commit((current) => toggleCascaderBranch(index, current, node.value, maxSelected));
      }
    }
  }
  function searchKey(event: KeyboardEvent<HTMLElement>) {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") {
      return;
    }
    event.preventDefault();
    const rows = [
      ...(popup.current?.querySelectorAll<HTMLElement>(
        '[data-result]:not([data-config-disabled="true"])',
      ) ?? []),
    ];
    const current = rows.indexOf(event.currentTarget);
    reveal(rows[(current + (event.key === "ArrowDown" ? 1 : -1) + rows.length) % rows.length]);
  }
  useLayoutEffect(() => {
    if (view.panel === "overflow" && !folded.length) {
      restore.current = true;
      owner.close();
    }
    if (moveAfterRemoval.current !== null) {
      const actions = overflowPopup.current?.querySelectorAll<HTMLButtonElement>("[data-remove]");
      reveal(
        actions?.[Math.min(moveAfterRemoval.current, (actions?.length ?? 0) - 1)] ??
          overflow.current ??
          main.current,
      );
      moveAfterRemoval.current = null;
    }
  }, [entries.length, folded.length, view.panel, owner]);
  const description = controlProps?.["aria-describedby"],
    labelledBy = controlProps?.["aria-labelledby"];
  const allDisabled = index.roots.length > 0 && index.roots.every((node) => node.disabled);
  function nodeRow(node: IndexedCascaderNode, column: number) {
    const operation = node.isLeaf
      ? toggleCascaderLeaf(index, values, node.value, maxSelected)
      : toggleCascaderBranch(index, values, node.value, maxSelected);
    const branchState = getCascaderBranchState(node, values);
    const itemId = `${id}-node-${column}-${encodeURIComponent(key(node.value))}`;
    const isExpanded = view.browse[column] === node.value;
    return (
      <li key={key(node.value)} className="flex min-w-0 items-center gap-2 rounded-md px-1 py-1">
        {props.multiple && (
          <span className="tenon-cascader-check-cell">
            <Checkbox
              id={`${itemId}-check`}
              aria-labelledby={`${itemId}-label`}
              aria-describedby={operation.blockedByMaximum ? `${id}-quota` : description}
              checked={node.isLeaf ? selected.has(node.value) : branchState === "all"}
              indeterminate={branchState === "mixed"}
              disabled={
                node.disabled ||
                operation.blockedByMaximum ||
                (!node.isLeaf && branchState === "unavailable")
              }
              tabIndex={-1}
              data-batch={node.isLeaf ? undefined : key(node.value)}
              onCheckedChange={() =>
                node.isLeaf
                  ? choose(node)
                  : commit((current) =>
                      toggleCascaderBranch(index, current, node.value, maxSelected),
                    )
              }
            />
          </span>
        )}
        <Button
          id={itemId}
          type="button"
          variant="ghost"
          data-node=""
          data-node-key={encodeURIComponent(key(node.value))}
          data-config-disabled={node.disabled || undefined}
          aria-labelledby={`${itemId}-label`}
          aria-describedby={operation.blockedByMaximum ? `${id}-quota` : description}
          disabled={node.disabled}
          aria-disabled={(node.isLeaf && operation.blockedByMaximum) || undefined}
          aria-pressed={node.isLeaf ? selected.has(node.value) : undefined}
          aria-expanded={node.isLeaf ? undefined : isExpanded}
          aria-controls={!node.isLeaf && isExpanded ? `${id}-column-${column + 1}` : undefined}
          className="tenon-cascader-node h-auto min-h-8 min-w-0 flex-1 justify-between text-left whitespace-normal"
          onKeyDown={(event) => browseKey(event, node, column)}
          onClick={() => (node.isLeaf ? choose(node) : expand(node))}
        >
          <span id={`${itemId}-label`}>{node.label}</span>
          {!node.isLeaf && <RiArrowRightSLine aria-hidden="true" />}
        </Button>
      </li>
    );
  }
  return (
    <div
      ref={root}
      data-cascader=""
      className="tenon-form-cascader grid min-w-0 gap-2"
      onFocusCapture={() => {
        focused.current = true;
      }}
      onBlurCapture={finishBlur}
    >
      <div
        ref={control}
        data-form-control={readOnly ? undefined : ""}
        data-read-only={readOnly || undefined}
        data-invalid={controlProps?.["aria-invalid"] || undefined}
        // The stylesheet draws the editable box from the field's control tokens; the text size is
        // the field's control text size.
        className={`tenon-cascader-control flex min-w-0 flex-wrap items-center gap-1 ${readOnly ? "" : "rounded-lg border p-1 text-(length:--form-control-font-size,1em)"}`}
      >
        {props.multiple &&
          visible.map((entry) => (
            <span
              key={key(entry.value)}
              data-chip={key(entry.value)}
              className="tenon-cascader-chip inline-flex max-w-full min-w-0 items-center gap-1 rounded-sm bg-muted px-1 text-sm"
            >
              <span className="min-w-0 wrap-anywhere">
                <SelectionName entry={entry} />
              </span>
              {!readOnly && !disabled && !entry.disabled && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  aria-label={t("form.removeValue", {
                    name: entry.node?.textPath ?? rawText(entry.value),
                  })}
                  onClick={() => {
                    remove(entry.value);
                    queueMicrotask(() => main.current?.focus());
                  }}
                >
                  <RiCloseLine aria-hidden="true" />
                </Button>
              )}
            </span>
          ))}
        {!readOnly && (
          <Popover
            open={view.panel === "selection" && !disabled}
            onOpenChange={(open, details) => {
              if (open) {
                openSelection(details.event.type === "keydown");
              } else {
                restore.current =
                  details.reason !== "outside-press" && details.reason !== "focus-out";
                close();
              }
            }}
          >
            <PopoverTrigger
              ref={main}
              render={<Button type="button" variant="ghost" />}
              id={id}
              role="combobox"
              aria-controls={view.panel === "selection" ? `${id}-selection` : undefined}
              aria-expanded={view.panel === "selection"}
              name={controlProps?.name ?? name}
              data-form-composite=""
              data-action=""
              disabled={disabled}
              aria-labelledby={labelledBy}
              aria-describedby={description}
              aria-invalid={controlProps?.["aria-invalid"]}
              aria-required={controlProps?.["aria-required"]}
              className="tenon-cascader-main h-auto min-w-0 flex-1 justify-between text-left whitespace-normal"
              onKeyDown={(event) => {
                if (event.altKey && event.key === "ArrowDown") {
                  event.preventDefault();
                  openSelection(true);
                }
              }}
            >
              <span>
                {props.multiple && t("form.cascader.chooseMany")}
                {!props.multiple &&
                  (visible[0] ? (
                    <SelectionName entry={visible[0]} />
                  ) : (
                    t("form.cascader.chooseOne")
                  ))}
              </span>
              <RiArrowDownSLine aria-hidden="true" />
            </PopoverTrigger>
            <PopoverContent
              ref={popup}
              id={`${id}-selection`}
              align="start"
              anchor={selectionAnchor}
              aria-labelledby={labelledBy}
              aria-label={labelledBy ? undefined : t("form.cascader.options")}
              aria-describedby={description}
              initialFocus={initialSelectionFocus}
              finalFocus={() => finalFocus("selection")}
              className="tenon-cascader-popup gap-2 p-2"
              onFocusCapture={() => {
                focused.current = true;
              }}
              onBlurCapture={finishBlur}
            >
              {showSearch && (
                <Input
                  ref={input}
                  id={`${id}-search`}
                  aria-label={t("form.cascader.search")}
                  aria-describedby={description}
                  placeholder={t("form.cascader.searchPlaceholder")}
                  value={view.query}
                  onChange={(event) => owner.query(event.currentTarget.value)}
                  onKeyDown={(event) => {
                    if (event.key === "ArrowDown") {
                      event.preventDefault();
                      if (query) {
                        reveal(
                          popup.current?.querySelector<HTMLElement>(
                            '[data-result]:not([data-config-disabled="true"])',
                          ) ?? popup.current,
                        );
                      } else {
                        focusColumn(0);
                      }
                    }
                  }}
                />
              )}
              {query ? (
                <ul
                  aria-label={t("form.cascader.results")}
                  className="tenon-cascader-results grid gap-1 overflow-y-auto"
                >
                  {results.map((node) => {
                    const blocked =
                      props.multiple &&
                      toggleCascaderLeaf(index, values, node.value, maxSelected).blockedByMaximum;
                    return (
                      <li key={key(node.value)}>
                        <Button
                          type="button"
                          variant="ghost"
                          className="tenon-cascader-result h-auto min-h-8 w-full justify-start text-left whitespace-normal"
                          data-result=""
                          data-config-disabled={node.disabled || undefined}
                          disabled={node.disabled}
                          aria-disabled={blocked || undefined}
                          aria-pressed={selected.has(node.value)}
                          aria-describedby={blocked ? `${id}-quota` : description}
                          onKeyDown={searchKey}
                          onClick={() => choose(node)}
                        >
                          <span className="min-w-0 wrap-anywhere">
                            <Path node={node} />
                          </span>
                        </Button>
                      </li>
                    );
                  })}
                  {!results.length && <li>{t("form.cascader.noMatch")}</li>}
                </ul>
              ) : (
                <div
                  data-columns=""
                  className="tenon-cascader-columns flex min-w-0 overflow-x-auto"
                >
                  {columns.map(({ nodes, columnKey }, column) => (
                    <div
                      key={columnKey}
                      id={`${id}-column-${column}`}
                      data-column={column}
                      role="group"
                      aria-label={t("form.cascader.level", { level: column + 1 })}
                      className="tenon-cascader-column shrink-0 overflow-y-auto border-r last:border-r-0"
                    >
                      <ul>{nodes.map((node) => nodeRow(node, column))}</ul>
                    </div>
                  ))}
                </div>
              )}
              {!index.roots.length && <p>{t("form.cascader.noOptions")}</p>}
              {allDisabled && <p>{t("form.cascader.allDisabled")}</p>}
              {props.multiple && maxSelected !== undefined && (
                <p id={`${id}-quota`}>{t("form.cascader.quota", { maximum: maxSelected })}</p>
              )}
            </PopoverContent>
          </Popover>
        )}
        {readOnly && !props.multiple && (
          <span>
            {visible[0] ? (
              <SelectionName entry={visible[0]} />
            ) : (
              <TenonFormValueSymbol type="empty" />
            )}
          </span>
        )}
        {readOnly && props.multiple && !entries.length && <TenonFormValueSymbol type="empty" />}
        {folded.length > 0 && (
          <Popover
            open={view.panel === "overflow" && !disabled}
            onOpenChange={(open, details) => {
              restore.current =
                details.reason !== "outside-press" && details.reason !== "focus-out";
              if (open) {
                owner.open("overflow");
              } else {
                close();
              }
            }}
          >
            <PopoverTrigger
              ref={overflow}
              render={<Button type="button" variant="secondary" size="xs" />}
              disabled={disabled}
              id={`${id}-more`}
              aria-label={t("form.moreSelected", { count: folded.length })}
              aria-labelledby={labelledBy ? `${labelledBy} ${id}-more` : undefined}
              aria-describedby={description}
            >
              +{folded.length}
            </PopoverTrigger>
            <PopoverContent
              ref={overflowPopup}
              className="tenon-cascader-overflow"
              id={`${id}-overflow`}
              aria-label={labelledBy ? undefined : t("form.cascader.moreSelected")}
              aria-labelledby={labelledBy ? `${labelledBy} ${id}-more` : undefined}
              aria-describedby={description}
              finalFocus={() => finalFocus("overflow")}
              onFocusCapture={() => {
                focused.current = true;
              }}
              onBlurCapture={finishBlur}
            >
              <ul className="tenon-cascader-results grid gap-2 overflow-y-auto">
                {folded.map((entry, i) => (
                  <li key={key(entry.value)} className="flex min-w-0 items-center gap-2">
                    <span className="min-w-0 flex-1">
                      <SelectionName entry={entry} />
                    </span>
                    {!readOnly && !entry.disabled && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-xs"
                        data-remove=""
                        aria-label={t("form.removeValue", {
                          name: entry.node?.textPath ?? rawText(entry.value),
                        })}
                        onClick={() => {
                          moveAfterRemoval.current = i;
                          remove(entry.value);
                        }}
                      >
                        <RiCloseLine aria-hidden="true" />
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            </PopoverContent>
          </Popover>
        )}
        {allowClear && !readOnly && values.length > 0 && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={disabled}
            className="tenon-cascader-clear"
            aria-label={t("form.cascader.clear")}
            onClick={() => {
              const current = props.field ? props.field.store.get().value : props.value;
              if (
                current === null ||
                current === undefined ||
                (Array.isArray(current) && current.length === 0)
              ) {
                return;
              }
              if (props.multiple) {
                commit((values) => ({
                  values: [],
                  changed: values.length > 0,
                  blockedByMaximum: false,
                }));
              } else {
                owner.markOwn(null);
                props.onChange?.(null);
              }
              queueMicrotask(() => main.current?.focus());
            }}
          >
            {t("form.clear")}
          </Button>
        )}
      </div>
      {duplicates.length > 0 && <p>{t("form.cascader.duplicates")}</p>}
    </div>
  );
}

function readViewValues(value: unknown, multiple: boolean): CascaderPrimitive[] {
  if (multiple) {
    return Array.isArray(value) &&
      value.every(
        (entry) =>
          typeof entry === "string" || typeof entry === "number" || typeof entry === "boolean",
      )
      ? [...value]
      : [];
  }
  return typeof value === "string" || typeof value === "number" || typeof value === "boolean"
    ? [value]
    : [];
}
export function TenonFormCascader<Model, Name extends CascaderFieldName<Model>>({
  field,
  controlProps,
  index,
  multiple = false,
  allowClear = false,
  showSearch = true,
  maxSelected,
  maxTagCount = 3,
}: {
  field: TenonFormFieldBinding<Model, Name> & CascaderViewBinding;
  controlProps: TenonControlAssociations;
  index: CascaderIndex;
  multiple?: boolean;
  allowClear?: boolean;
  showSearch?: boolean;
  maxSelected?: number;
  maxTagCount?: number;
}) {
  // A read-only control, such as one held by a workflow lock, keeps the editable view and refuses
  // writes; the read-only display is CascaderReadOnly.
  function write(proposed: unknown) {
    if (controlProps.disabled || controlProps.readOnly) {
      return;
    }
    const current = field.store.get().value;
    if (
      isCascaderFieldValue<Model, Name>(proposed, {
        multiple,
        nullable: allowClear,
        offeredValues: getCascaderOfferedValues(index, current),
      })
    ) {
      field.handleChange(proposed);
    }
  }
  const common = {
    store: field.form.store,
    name: String(field.name),
    field,
    index,
    controlProps,
    showSearch,
    allowClear,
    maxSelected,
    maxTagCount,
    disabled: controlProps.disabled,
    onBlur: field.handleBlur,
  };
  const values = readViewValues(field.store.get().value, multiple);
  return multiple ? (
    <CascaderView {...common} multiple value={values} onChange={write} />
  ) : (
    <CascaderView {...common} value={values[0] ?? null} onChange={write} />
  );
}
export function CascaderReadOnly({
  store,
  name,
  field,
  index,
  value,
  multiple = false,
  maxTagCount = 3,
  disabled = false,
}: {
  store: object;
  name: string;
  field?: CascaderViewBinding;
  index: CascaderIndex;
  value: unknown;
  multiple?: boolean;
  maxTagCount?: number;
  disabled?: boolean;
}) {
  const common = { store, name, field, index, readOnly: true, disabled, maxTagCount };
  const values = readViewValues(value, multiple);
  return multiple ? (
    <CascaderView {...common} multiple value={values} />
  ) : (
    <CascaderView {...common} value={values[0] ?? null} />
  );
}
