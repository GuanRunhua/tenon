import type { Tooltip } from "@base-ui/react/tooltip";
import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

import type { ResolvedFormPresentation } from "#/components/form/form-presentation/hooks/use-form-presentation.ts";
import { useTenonConfig } from "#/components/tenon/tenon-config-provider/hooks/use-tenon-config.ts";

// Share measured reflow and label discovery without touching any control's value or identity.
// TenonForm also passes its code-only xl size, which here only triggers re-measurement.
export function useFormFieldLayout(
  profile: Omit<ResolvedFormPresentation, "size"> & {
    size: ResolvedFormPresentation["size"] | "xl";
  },
  label: ReactNode,
  required: boolean,
  isVisible = true,
) {
  const config = useTenonConfig();
  const { t } = useTranslation(["common"]);
  const root = useRef<HTMLDivElement>(null);
  const labelText = useRef<HTMLSpanElement>(null);
  const tooltipActions = useRef<Tooltip.Root.Actions>(null);
  const [geometry, setGeometry] = useState({
    isStacked: false,
    isCoarse: false,
    isTruncated: false,
    naturalLabelWidth: 0,
  });
  const [isPopupOpen, setIsPopupOpen] = useState(false);
  const [isFocusPopupDismissed, setIsFocusPopupDismissed] = useState(false);
  const [hasFocus, setHasFocus] = useState(false);
  useEffect(() => {
    if (!isVisible) {
      return;
    }
    const element = root.current;
    if (!element) {
      return;
    }
    const media = window.matchMedia?.("(pointer: coarse)");
    // Measure this field, so a narrow dialog also stacks in a wide viewport and after font loading.
    function measure() {
      if (!element) {
        return;
      }
      const fieldStyles = getComputedStyle(element);
      const fontSize = Number.parseFloat(fieldStyles.fontSize) || 14;
      // The computed width is layout: fractional, and blind to transforms.
      const width = Number.parseFloat(fieldStyles.width) || 0;
      // An opening popup starts scaled down and its end resizes nothing, so client rects are
      // divided back to the layout widths the settled field shows.
      const scale = width > 0 ? element.getBoundingClientRect().width / width : 1;
      const layoutWidth = (node: Element) => node.getBoundingClientRect().width / scale;
      const labelElement = element.querySelector<HTMLElement>(
        ":scope > .tenon-form-label, :scope > .tenon-form-label-region .tenon-form-label",
      );
      const text = labelText.current;
      let naturalLabelWidth = 0;
      if (text) {
        // Only the label is measured unwrapped; allocated stacked width must not block recovery.
        const previousStyle = text.getAttribute("style");
        text.style.position = "absolute";
        text.style.width = "max-content";
        text.style.whiteSpace = "nowrap";
        // Fractions count: scrollWidth would round them away and leave the text a fraction short.
        naturalLabelWidth = layoutWidth(text);
        if (previousStyle === null) {
          text.removeAttribute("style");
        } else {
          text.setAttribute("style", previousStyle);
        }
      }
      const adornments = labelElement?.querySelectorAll<HTMLElement>(
        ":scope > [data-form-mark], :scope > [data-form-colon-mark]",
      );
      for (const adornment of adornments ?? []) {
        naturalLabelWidth += layoutWidth(adornment);
      }
      naturalLabelWidth +=
        (Number.parseFloat(labelElement ? getComputedStyle(labelElement).columnGap : "0") || 0) *
        (adornments?.length ?? 0);
      // A native-bound row's label-end description trigger occupies the same inline label column.
      const labelRow = labelElement?.parentElement;
      if (labelRow?.parentElement?.classList.contains("tenon-form-label-region")) {
        const rowGap = Number.parseFloat(getComputedStyle(labelRow).columnGap) || 0;
        for (const sibling of labelRow.children) {
          if (sibling !== labelElement) {
            naturalLabelWidth += layoutWidth(sibling) + rowGap;
          }
        }
      }
      let controlMinimum = fontSize * 13;
      // Respect declared minima without treating the currently allocated control width as a minimum.
      const controls = element.querySelectorAll<HTMLElement>(
        ".tenon-form-control-group, .tenon-form-control-group > *, .tenon-form-control-group :is([data-slot=input], [data-slot=select-trigger], [data-form-control], [data-slot=input-group])",
      );
      for (const control of controls) {
        const minimum = getComputedStyle(control).minWidth;
        if (minimum.endsWith("px")) {
          controlMinimum = Math.max(controlMinimum, Number.parseFloat(minimum) || 0);
        } else {
          // A full-width cap lets stacked controls fit; its absolute minimum still decides reflow.
          const cappedMinimum = /^min\((\d+(?:\.\d+)?)px,\s*100%\)$/.exec(minimum);
          if (cappedMinimum) {
            controlMinimum = Math.max(controlMinimum, Number(cappedMinimum[1]));
          }
        }
      }
      const labelWidth = profile.layout === "horizontal" ? profile.labelWidth : naturalLabelWidth;
      const gap = Number.parseFloat(fieldStyles.columnGap) || 0;
      const isStacked =
        profile.layout !== "vertical" && width > 0 && width < labelWidth + gap + controlMinimum;
      const isCoarse = media?.matches ?? false;
      const isTruncated =
        (labelText.current?.scrollWidth ?? 0) > (labelText.current?.clientWidth ?? 0);
      if (isStacked || isCoarse || profile.labelWrap !== "ellipsis" || !isTruncated) {
        setIsPopupOpen(false);
      }
      // A resize that leaves every fact equal, such as a sidebar move, keeps the field as it is.
      // The computed width is rounded, so the scale and the label width jitter by ten-thousandths
      // of a pixel as the field resizes; only a real change counts.
      setGeometry((before) =>
        before.isStacked === isStacked &&
        before.isCoarse === isCoarse &&
        before.isTruncated === isTruncated &&
        Math.abs(before.naturalLabelWidth - naturalLabelWidth) < 0.01
          ? before
          : { isStacked, isCoarse, isTruncated, naturalLabelWidth },
      );
    }
    measure();
    const observer =
      typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(measure);
    observer?.observe(element);
    if (labelText.current) {
      observer?.observe(labelText.current);
    }
    // A lazy-loaded control replaces its Suspense fallback without resizing the row itself, so
    // watching this row's own control slot for lazy-placeholder swaps re-measures control min-width
    // without reacting to nested FormList child fields.
    const controlSlot = [...element.querySelectorAll<HTMLElement>("[data-form-control-slot]")].find(
      (slot) => slot.closest("[data-form-field]") === element,
    );
    const isOwnSlotTarget = (target: Node) =>
      target instanceof Element &&
      target.closest("[data-form-field]") === element &&
      target.closest("[data-form-control-slot]") === controlSlot;
    const ownsLazyMarker = (node: Node) => {
      if (!(node instanceof Element)) {
        return false;
      }
      if (node.hasAttribute("data-tenon-form-loading")) {
        return true;
      }
      for (const marker of node.querySelectorAll("[data-tenon-form-loading]")) {
        const ownerField = marker.closest("[data-form-field]");
        if (ownerField === null || ownerField === element) {
          return true;
        }
      }
      return false;
    };
    const mutations =
      controlSlot && typeof MutationObserver !== "undefined"
        ? new MutationObserver((records) => {
            const didSwapLazyControl = records.some(
              (record) =>
                isOwnSlotTarget(record.target) &&
                [...record.removedNodes, ...record.addedNodes].some(ownsLazyMarker),
            );
            if (didSwapLazyControl) {
              measure();
            }
          })
        : undefined;
    if (controlSlot) {
      mutations?.observe(controlSlot, { childList: true, subtree: true });
    }
    window.addEventListener("resize", measure);
    media?.addEventListener("change", measure);
    document.fonts?.addEventListener("loadingdone", measure);
    return () => {
      observer?.disconnect();
      mutations?.disconnect();
      window.removeEventListener("resize", measure);
      media?.removeEventListener("change", measure);
      document.fonts?.removeEventListener("loadingdone", measure);
    };
  }, [
    isVisible,
    profile.layout,
    profile.labelWidth,
    profile.labelWrap,
    profile.requiredMark,
    profile.hasColon,
    profile.size,
    required,
    label,
    t,
    config.tokens.typography.fontFamily,
    config.tokens.typography.rootFontSizePx,
  ]);
  const effectiveLayout = geometry.isStacked ? "stacked" : profile.layout;
  const effectiveWrap = geometry.isStacked || geometry.isCoarse ? "wrap" : profile.labelWrap;
  const hasColon =
    profile.hasColon && (effectiveLayout === "horizontal" || effectiveLayout === "inline");
  const hasFullNamePopup = effectiveWrap === "ellipsis" && geometry.isTruncated;
  return {
    root,
    labelText,
    tooltipActions,
    effectiveLayout,
    effectiveWrap,
    hasColon,
    hasFullNamePopup,
    isPopupOpen,
    setIsPopupOpen,
    isFocusPopupDismissed,
    setIsFocusPopupDismissed,
    hasFocus,
    setHasFocus,
    // The unwrapped label plus its marks, for callers that size a shared label column.
    naturalLabelWidth: geometry.naturalLabelWidth,
  };
}
