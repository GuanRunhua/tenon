import { RiCloseLine, RiSearchLine } from "@remixicon/react";
import { cn } from "cn";
import { useId, useLayoutEffect, useRef, useState } from "react";
import type { ComponentProps } from "react";
import { useTranslation } from "react-i18next";

import { FormPresentation } from "#/components/form/form-presentation/form-presentation.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Checkbox } from "#/components/ui/checkbox.tsx";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "#/components/ui/empty.tsx";
import { Input } from "#/components/ui/input.tsx";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "#/components/ui/select.tsx";
import { PERMISSIONS } from "@tenon/contracts/permissions";
import type { Permission } from "@tenon/contracts/permissions";

import { PermissionRow } from "./components/permission-row/permission-row.tsx";

type PermissionFieldsProps = Pick<
  ComponentProps<"div">,
  "id" | "aria-labelledby" | "aria-describedby" | "aria-invalid"
> & { value: Permission[]; onChange: (value: Permission[]) => void };
type PermissionModule = Permission extends `${infer Module}.${string}` ? Module : never;
// Navigation and filtering remain local UI state; only explicit selection changes the role draft.
// The editor is the control a TenonFormItem renders, so its labelled group takes a failed submit's
// focus. It scrolls with the dialog body, while its search row and desktop module rail stick.
export function PermissionFields({
  id,
  "aria-labelledby": labelledBy,
  "aria-describedby": describedBy,
  "aria-invalid": isInvalid,
  value,
  onChange,
}: PermissionFieldsProps) {
  const { t } = useTranslation(["role", "common"]);
  const [keyword, setKeyword] = useState("");
  const [isSelectedOnly, setIsSelectedOnly] = useState(false);
  const selectedOnlyLabelId = useId();
  const firstPermission = PERMISSIONS.at(0);
  const [activeModule, setActiveModule] = useState(
    firstPermission?.slice(0, firstPermission.indexOf(".")) ?? "",
  );
  const editor = useRef<HTMLDivElement>(null);
  const searchRow = useRef<HTMLDivElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const rows = useRef<HTMLDivElement>(null);
  const changedControl = useRef<Element | null>(null);
  const moduleCopy = new Map<string, { label: string; description: string }>(
    Object.entries({
      user: {
        label: t("common:permissionGroups.user"),
        description: t("permissionEditor.modules.user"),
      },
      role: {
        label: t("common:permissionGroups.role"),
        description: t("permissionEditor.modules.role"),
      },
      auditLog: {
        label: t("common:permissionGroups.auditLog"),
        description: t("permissionEditor.modules.auditLog"),
      },
      email: {
        label: t("common:permissionGroups.email"),
        description: t("permissionEditor.modules.email"),
      },
    } satisfies Record<PermissionModule, { label: string; description: string }>),
  );
  const query = keyword.trim().toLocaleLowerCase();
  const modules = Array.from(
    new Set(PERMISSIONS.map((permission) => permission.slice(0, permission.indexOf(".")))),
  ).map((id) => {
    const permissions = PERMISSIONS.filter((permission) => permission.startsWith(id + "."));
    const label = moduleCopy.get(id)?.label ?? id;
    const visible = permissions.filter(
      (permission) =>
        (!isSelectedOnly || value.includes(permission)) &&
        (!query ||
          [
            id,
            label,
            permission,
            t(`common:permissions.${permission}`),
            t(`permissionDescriptions.${permission}`),
          ].some((text) => text.toLocaleLowerCase().includes(query))),
    );
    return {
      id,
      label,
      description: moduleCopy.get(id)?.description,
      permissions,
      visible,
      selected: permissions.filter((permission) => value.includes(permission)).length,
    };
  });
  const visibleModules = modules.filter((module) => module.visible.length > 0);
  const currentModule =
    visibleModules.find((module) => module.id === activeModule) ?? visibleModules[0];
  const isFiltered = Boolean(query) || isSelectedOnly;
  const selectedCount = t("permissionEditor.selected", {
    selected: value.length,
    total: PERMISSIONS.length,
  });

  // The stuck search row's height, which wraps and changes with the phone module row, places the
  // rail below it and keeps a focused row from scrolling under it.
  useLayoutEffect(() => {
    const element = editor.current;
    const row = searchRow.current;
    if (!element || !row || typeof ResizeObserver === "undefined") {
      return;
    }
    const observer = new ResizeObserver(() => {
      element.style.setProperty("--permission-search-height", `${row.offsetHeight}px`);
    });
    observer.observe(row);
    return () => observer.disconnect();
  }, []);

  // If selected-only removes the focused row, return focus to the next row or search, never the page body.
  useLayoutEffect(() => {
    if (
      changedControl.current &&
      !changedControl.current.isConnected &&
      document.activeElement === document.body
    ) {
      const next = rows.current?.querySelector<HTMLElement>(
        '[role="checkbox"]:not([aria-disabled="true"])',
      );
      (next ?? searchInput.current)?.focus();
    }
    changedControl.current = null;
  }, [value]);

  // A batch changes its displayed scope only; surviving writes keep that module's Read grant.
  function changeSelection(
    moduleId: string,
    scope: readonly Permission[],
    action: "select" | "read" | "clear",
  ) {
    const next = new Set(value);
    const read = PERMISSIONS.find((permission) => permission === moduleId + ".read");
    for (const permission of scope) {
      if (action === "select") {
        next.add(permission);
      } else {
        next.delete(permission);
      }
    }
    const hasWrite = Array.from(next).some(
      (permission) => permission.startsWith(moduleId + ".") && permission !== read,
    );
    if (
      read &&
      (action === "read" || (hasWrite && (value.includes(read) || action === "select")))
    ) {
      next.add(read);
    }
    if (next.size !== value.length || value.some((permission) => !next.has(permission))) {
      changedControl.current = document.activeElement;
      onChange(PERMISSIONS.filter((permission) => next.has(permission)));
    }
  }
  // Recovery resets the view only; it never edits a stored permission set.
  function resetFilters() {
    setKeyword("");
    setIsSelectedOnly(false);
    searchInput.current?.focus();
  }
  return (
    <div
      ref={editor}
      id={id}
      role="group"
      data-form-composite=""
      data-form-invalid={isInvalid}
      tabIndex={-1}
      aria-labelledby={labelledBy}
      aria-describedby={describedBy}
      className="grid gap-3"
    >
      <div
        className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground"
        aria-live="polite"
      >
        <span>{selectedCount}</span>
        <span className="hidden sm:inline">
          {t("permissionEditor.moduleCount", {
            selected: modules.filter((module) => module.selected > 0).length,
          })}
        </span>
      </div>
      {/* Sticks at the body's top edge, rising through the body padding the preset sets. Phones
          keep the module selector and the selected count in it. */}
      <FormPresentation
        ref={searchRow}
        profile={{ layout: "inline" }}
        className="sticky -top-(--dialog-body-padding-top) z-10 grid gap-2 bg-popover py-2.5"
      >
        <div className="flex items-center gap-3">
          <div className="relative min-w-0 flex-1">
            <RiSearchLine
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              ref={searchInput}
              type="search"
              autoComplete="off"
              // The text clears the Clear button, which is as wide as the control is tall.
              className="pr-[calc(var(--form-control-min-height)+(--spacing(2)))] pl-9 [&::-webkit-search-cancel-button]:appearance-none"
              aria-label={t("permissionEditor.search")}
              placeholder={t("permissionEditor.search")}
              value={keyword}
              onChange={(event) => setKeyword(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                }
              }}
            />
            {keyword && (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="absolute top-0 right-0 h-full w-10 [--button-min-height:var(--form-control-min-height)] [--button-min-width:var(--form-control-min-height)] pointer-coarse:w-11"
                aria-label={t("permissionEditor.clearSearch")}
                onClick={() => {
                  setKeyword("");
                  searchInput.current?.focus();
                }}
              >
                <RiCloseLine aria-hidden="true" />
              </Button>
            )}
          </div>
          <label className="flex min-h-10 shrink-0 cursor-pointer items-center gap-2 px-1 text-sm pointer-coarse:min-h-11">
            <Checkbox
              aria-label={t("permissionEditor.selectedOnly")}
              aria-labelledby={selectedOnlyLabelId}
              checked={isSelectedOnly}
              onCheckedChange={setIsSelectedOnly}
            />
            <span id={selectedOnlyLabelId}>{t("permissionEditor.selectedOnly")}</span>
          </label>
        </div>
        {currentModule && (
          <div className="flex items-center gap-3 md:hidden">
            <Select
              value={currentModule.id}
              onValueChange={(moduleId) => {
                if (
                  typeof moduleId === "string" &&
                  visibleModules.some((module) => module.id === moduleId)
                ) {
                  setActiveModule(moduleId);
                }
              }}
            >
              <SelectTrigger
                className="min-w-0 flex-1"
                aria-label={t("permissionEditor.moduleSelector")}
              >
                <SelectValue>{currentModule.label}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                {visibleModules.map((module) => (
                  <SelectItem key={module.id} value={module.id}>
                    {module.label} · {module.selected}/{module.permissions.length}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <span className="shrink-0 text-xs text-muted-foreground">{selectedCount}</span>
          </div>
        )}
      </FormPresentation>
      {/* Clipping without scrolling keeps the rounded corners and leaves the rail free to stick. */}
      <div className="flex min-h-90 flex-col overflow-clip rounded-lg border **:scroll-mt-[calc(var(--permission-search-height,0px)+(--spacing(2)))] md:flex-row">
        <nav
          className="hidden w-52 shrink-0 border-r bg-muted/30 p-2 md:block"
          aria-label={t("permissionEditor.moduleNavigation")}
        >
          <div className="sticky top-[calc(var(--permission-search-height,0px)-var(--dialog-body-padding-top,0px)+(--spacing(3)))] grid gap-0.5">
            {visibleModules.map((module) => {
              const selectedVisible = module.visible.filter((permission) =>
                value.includes(permission),
              ).length;
              return (
                <div
                  key={module.id}
                  className={cn(
                    "flex min-h-11 items-center gap-3 rounded-md px-3 hover:bg-muted/50",
                    currentModule?.id === module.id && "bg-primary/8 text-primary",
                  )}
                >
                  <Checkbox
                    aria-label={t("permissionEditor.moduleToggle", { name: module.label })}
                    checked={selectedVisible === module.visible.length}
                    indeterminate={selectedVisible > 0 && selectedVisible < module.visible.length}
                    className="data-indeterminate:border-primary data-indeterminate:bg-primary data-indeterminate:text-primary-foreground data-indeterminate:before:h-0.5 data-indeterminate:before:w-2 data-indeterminate:before:bg-current data-indeterminate:[&_svg]:hidden"
                    onCheckedChange={(checked) => {
                      setActiveModule(module.id);
                      changeSelection(module.id, module.visible, checked ? "select" : "clear");
                    }}
                  />
                  <button
                    type="button"
                    className="flex min-h-10 min-w-0 flex-1 items-center justify-between gap-2 rounded-sm text-left text-sm outline-none pointer-coarse:min-h-11"
                    aria-current={currentModule?.id === module.id ? "true" : undefined}
                    onClick={() => setActiveModule(module.id)}
                  >
                    <span className="truncate">{module.label}</span>
                    <span className="text-xs text-muted-foreground tabular-nums">
                      {t("permissionEditor.moduleSelected", {
                        selected: module.selected,
                        total: module.permissions.length,
                      })}
                    </span>
                  </button>
                </div>
              );
            })}
          </div>
        </nav>
        <div className="flex min-w-0 flex-1 flex-col">
          {currentModule ? (
            <>
              <div className="border-b p-3">
                <h3 className="hidden text-sm font-medium md:block">{currentModule.label}</h3>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  {currentModule.description}
                </p>
                <div className="mt-2 flex flex-wrap gap-1">
                  <Button
                    type="button"
                    variant="outline"
                    className="pointer-coarse:h-11"
                    aria-label={t(
                      isFiltered
                        ? "permissionEditor.selectResults"
                        : "permissionEditor.selectModule",
                    )}
                    onClick={() =>
                      changeSelection(currentModule.id, currentModule.visible, "select")
                    }
                  >
                    {t("permissionEditor.select")}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    className="pointer-coarse:h-11"
                    aria-label={t(
                      isFiltered ? "permissionEditor.readResults" : "permissionEditor.readModule",
                    )}
                    onClick={() => changeSelection(currentModule.id, currentModule.visible, "read")}
                  >
                    {t("permissionEditor.read")}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    className="pointer-coarse:h-11"
                    aria-label={t(
                      isFiltered ? "permissionEditor.clearResults" : "permissionEditor.clearModule",
                    )}
                    onClick={() =>
                      changeSelection(currentModule.id, currentModule.visible, "clear")
                    }
                  >
                    {t("permissionEditor.clear")}
                  </Button>
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  {t(isFiltered ? "permissionEditor.scopeResults" : "permissionEditor.scopeModule")}
                </p>
              </div>
              <div ref={rows}>
                {currentModule.visible.map((permission) => {
                  const read = PERMISSIONS.find((key) => key === currentModule.id + ".read");
                  const isLocked =
                    permission === read &&
                    value.includes(permission) &&
                    value.some((key) => key.startsWith(currentModule.id + ".") && key !== read);
                  return (
                    <PermissionRow
                      key={permission}
                      permission={permission}
                      isChecked={value.includes(permission)}
                      isLocked={isLocked}
                      onCheckedChange={(checked) =>
                        changeSelection(
                          currentModule.id,
                          [permission],
                          checked ? "select" : "clear",
                        )
                      }
                    />
                  );
                })}
              </div>
            </>
          ) : (
            <Empty size="compact">
              <EmptyHeader>
                <EmptyMedia>
                  <RiSearchLine aria-hidden="true" />
                </EmptyMedia>
                <EmptyTitle>
                  <h3>
                    {t(
                      isSelectedOnly && value.length === 0
                        ? "permissionEditor.noSelected"
                        : "permissionEditor.noMatches",
                    )}
                  </h3>
                </EmptyTitle>
                <EmptyDescription>{t("permissionEditor.emptyDescription")}</EmptyDescription>
              </EmptyHeader>
              <EmptyContent>
                <Button type="button" variant="outline" size="sm" onClick={resetFilters}>
                  {t(
                    isSelectedOnly && value.length === 0
                      ? "permissionEditor.showAll"
                      : "permissionEditor.resetFilters",
                  )}
                </Button>
              </EmptyContent>
            </Empty>
          )}
        </div>
      </div>
      <p className="hidden text-xs leading-relaxed text-muted-foreground md:block">
        {t("permissionEditor.dependency")}
      </p>
    </div>
  );
}
