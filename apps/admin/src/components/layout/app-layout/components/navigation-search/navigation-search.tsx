import { Autocomplete } from "@base-ui/react/autocomplete";
import { RiSearchLine } from "@remixicon/react";
import { useRouter } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { ErrorReference } from "#/components/errors/error-reference/error-reference.tsx";
import { useTenonConfig } from "#/components/tenon/tenon-config-provider/hooks/use-tenon-config.ts";
import { Button } from "#/components/ui/button.tsx";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "#/components/ui/dialog.tsx";
import { Empty, EmptyHeader, EmptyMedia, EmptyTitle } from "#/components/ui/empty.tsx";
import { Input } from "#/components/ui/input.tsx";
import { useCurrentAccount } from "#/hooks/use-current-account.ts";
import { usePreferences } from "#/hooks/use-preferences.ts";
import { getErrorMessage } from "#/lib/utils/error-message.util.ts";
import type { NavItem } from "#/lib/utils/navigation.util.ts";

import { useAppFrame } from "../../hooks/use-app-frame.ts";

// Existing modal/field owners retain focus when a global shortcut is pressed.
function hasFocusOwner() {
  const active = document.activeElement;
  if (
    active instanceof HTMLElement &&
    active.closest('form, input, textarea, [contenteditable="true"]')
  ) {
    return true;
  }
  return [
    ...document.querySelectorAll<HTMLElement>(
      '[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"], [data-slot="popover-content"]',
    ),
  ].some((element) => {
    if (element.closest("[hidden]")) {
      return false;
    }
    // A modal retains its focus lifecycle through exit until the primitive hides/unmounts it.
    if (element.matches('[role="dialog"], [role="alertdialog"]')) {
      return true;
    }
    return (
      !element.closest("[inert], [data-closed]") &&
      (element.hasAttribute("data-open") || !element.hasAttribute("data-slot"))
    );
  });
}

export function NavigationSearch() {
  const config = useTenonConfig();
  const { t } = useTranslation(["common"]);
  const router = useRouter();
  const { projection, sections, mainRef, headerRef } = useAppFrame();
  const accountId = usePreferences((state) => state.accountId);
  const canSave = usePreferences((state) => state.canSave);
  const { account } = useCurrentAccount();
  const isEligible = canSave && account?.id === accountId && !account?.isPasswordSetupRequired;
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [error, setError] = useState<unknown>();
  const [isNavigating, setIsNavigating] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const returnFocus = useRef<HTMLElement | null>(null);
  const hasNavigated = useRef(false);
  const trails = new Map<string, string>();
  function collectTrails(items: readonly NavItem[], ancestors: readonly string[]) {
    for (const item of items) {
      trails.set(item.id, ancestors.join(" / "));
      collectTrails(item.children, [...ancestors, t(item.title)]);
    }
  }
  for (const section of sections) {
    collectTrails(section.items, section.title ? [t(section.title)] : []);
  }
  const items = projection.pages
    .filter((page) => page.to)
    .map((page) => ({ ...page, label: t(page.title), trail: trails.get(page.id) ?? "" }));
  if (!isEligible && isOpen) {
    setIsOpen(false);
    setError(undefined);
  }
  function openSearch() {
    if (!isEligible || isOpen || hasFocusOwner()) {
      return;
    }
    returnFocus.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    hasNavigated.current = false;
    setError(undefined);
    setQuery("");
    setIsOpen(true);
  }
  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if (
        event.defaultPrevented ||
        event.repeat ||
        event.isComposing ||
        event.altKey ||
        event.shiftKey ||
        !(event.metaKey || event.ctrlKey) ||
        event.key.toLowerCase() !== "k"
      ) {
        return;
      }
      if (!isEligible || isOpen || hasFocusOwner()) {
        return;
      }
      event.preventDefault();
      openSearch();
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  });
  async function navigate(id: string) {
    if (isNavigating || !isEligible) {
      return;
    }
    const page = items.find((item) => item.id === id);
    if (!page?.to) {
      return;
    }
    setIsNavigating(true);
    setError(undefined);
    try {
      await router.navigate({ to: page.to });
      hasNavigated.current = true;
      setIsOpen(false);
    } catch (failure) {
      setError(failure);
    } finally {
      setIsNavigating(false);
    }
  }
  return (
    <>
      {config.layout.isNavigationSearchVisible && (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="size-9 pointer-coarse:size-11"
          aria-label={t("navigation.searchTitle")}
          aria-keyshortcuts="Meta+K Control+K"
          disabled={!isEligible}
          onClick={openSearch}
        >
          <RiSearchLine aria-hidden="true" className="size-4.5" />
        </Button>
      )}
      <Dialog
        open={isOpen}
        onOpenChange={setIsOpen}
        onOpenChangeComplete={(open) => {
          if (!open && hasNavigated.current && isEligible) {
            const target = mainRef.current?.querySelector<HTMLElement>("h1") ?? mainRef.current;
            target?.focus({ preventScroll: true });
          }
        }}
      >
        <DialogContent
          initialFocus={inputRef}
          finalFocus={() => {
            if (hasNavigated.current || !isEligible) {
              return false;
            }
            if (
              returnFocus.current?.isConnected &&
              !returnFocus.current.closest("[inert], [hidden]")
            ) {
              return returnFocus.current;
            }
            return (
              headerRef.current?.querySelector<HTMLElement>(
                "[data-nav-toggle], a, button:not(:disabled)",
              ) ?? mainRef.current
            );
          }}
        >
          <DialogTitle>{t("navigation.searchTitle")}</DialogTitle>
          <DialogDescription>{t("navigation.searchNote")}</DialogDescription>
          <Autocomplete.Root
            items={items}
            value={query}
            onValueChange={setQuery}
            inline
            open
            autoHighlight="always"
            itemToStringValue={(item) => [item.trail, item.label].filter(Boolean).join(" ")}
          >
            <Autocomplete.Input
              ref={inputRef}
              render={<Input />}
              aria-label={t("navigation.searchTitle")}
              placeholder={t("navigation.searchPlaceholder")}
              disabled={isNavigating}
            />
            {/* The status element stays mounted to announce; Base UI renders the empty state inside
                it only when nothing matches. While empty it and an empty list leave the dialog's
                flow, so neither adds a gap. */}
            <Autocomplete.Empty className="empty:absolute">
              <Empty size="compact">
                <EmptyHeader>
                  <EmptyMedia>
                    <RiSearchLine aria-hidden="true" />
                  </EmptyMedia>
                  <EmptyTitle>{t("navigation.searchEmpty")}</EmptyTitle>
                </EmptyHeader>
              </Empty>
            </Autocomplete.Empty>
            <Autocomplete.List className="max-h-[50dvh] overflow-y-auto empty:hidden">
              {(item: (typeof items)[number]) => (
                <Autocomplete.Item
                  key={item.id}
                  value={item}
                  disabled={isNavigating}
                  className="flex min-h-10 items-center gap-2 rounded-lg px-3 py-2 outline-none data-highlighted:bg-accent data-highlighted:text-accent-foreground pointer-coarse:min-h-11"
                  onClick={() => void navigate(item.id)}
                >
                  <item.icon aria-hidden="true" className="size-4 shrink-0" />
                  <span className="min-w-0">
                    <span className="block">{item.label}</span>
                    {item.trail && (
                      <span className="block text-xs text-muted-foreground">{item.trail}</span>
                    )}
                  </span>
                </Autocomplete.Item>
              )}
            </Autocomplete.List>
          </Autocomplete.Root>
          {error !== undefined && (
            <div role="alert" className="text-sm text-tn-error-fg">
              <p>{getErrorMessage(error, t, "read")}</p>
              <ErrorReference error={error} />
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
