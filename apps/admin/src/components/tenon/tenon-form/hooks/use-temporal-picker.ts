import { useCallback, useLayoutEffect, useRef, useState } from "react";
import type { ComponentProps, FocusEvent, KeyboardEvent } from "react";

import type { Popover } from "#/components/ui/popover.tsx";

import type { TemporalPickerProps } from "../types/tenon-form-time.types.ts";
import { useTenonFormInteraction } from "./use-tenon-form-scope.ts";

// A confirmed editing session: only Escape cancels it; other accepted closes keep its pending edit.
type PendingSession = {
  hasPending: () => boolean;
  cancel: () => void;
  keep: () => void;
  confirm: () => void;
};

// Temporal editors share one popup state owner and treat their input and portal as one field.
export function useTemporalPicker({
  open,
  defaultOpen = false,
  openOnFocus = true,
  onOpenChange,
  disabled,
  onBlur,
  session,
}: TemporalPickerProps & {
  disabled?: boolean;
  onBlur: () => void;
  session?: PendingSession;
}) {
  const interaction = useTenonFormInteraction();
  const [internalOpen, setInternalOpen] = useState(defaultOpen);
  const [focusPopup, setFocusPopup] = useState(false);
  const root = useRef<HTMLDivElement | null>(null);
  const popup = useRef<HTMLDivElement | null>(null);
  const origin = useRef<HTMLInputElement | null>(null);
  const returnFocus = useRef(false);
  const suppressFocus = useRef(false);
  const pointerFocusOpened = useRef(false);
  const pointerStarted = useRef(false);
  const lastRequest = useRef<{ event: Event; next: boolean } | undefined>(undefined);
  const pendingRequest = useRef<boolean | undefined>(undefined);
  const cancelOnClose = useRef(false);
  const attachPopup = useCallback((element: HTMLDivElement | null) => {
    popup.current = element;
  }, []);
  const isAvailable = !disabled && interaction.isActive && !interaction.isLocked;
  const effectiveOpen = open ?? internalOpen;
  const isOpen = effectiveOpen && isAvailable;
  const wasOpen = useRef(isOpen);
  if (!isAvailable && internalOpen) {
    setInternalOpen(false);
  }

  // Controlled requests notify the parent once; an ignored request has no local close effects.
  function request(next: boolean, restoreFocus = false, event?: Event, cancel = false) {
    if (next && (!isAvailable || !interaction.canInteract())) {
      return;
    }
    if (next === effectiveOpen) {
      return;
    }
    // Native reset/focus notifications can share one turn before React commits the first request.
    if (pendingRequest.current === next) {
      return;
    }
    pendingRequest.current = next;
    queueMicrotask(() => {
      if (pendingRequest.current === next) {
        pendingRequest.current = undefined;
      }
    });
    if (event && lastRequest.current?.event === event && lastRequest.current.next === next) {
      return;
    }
    if (event) {
      lastRequest.current = { event, next };
    }
    returnFocus.current = !next && restoreFocus;
    cancelOnClose.current = !next && cancel;
    if (open === undefined) {
      setInternalOpen(next);
    }
    onOpenChange?.(next);
  }
  useLayoutEffect(() => {
    if (wasOpen.current && !isOpen && !isAvailable) {
      // Workflow masking retires an ignored close gesture without canceling its pending edit.
      cancelOnClose.current = false;
      returnFocus.current = false;
      onOpenChange?.(false);
    }
    if (wasOpen.current && !isOpen && isAvailable && interaction.canInteract()) {
      if (cancelOnClose.current) {
        session?.cancel();
      } else {
        session?.keep();
      }
      cancelOnClose.current = false;
    }
    if (wasOpen.current && !isOpen && returnFocus.current && isAvailable) {
      suppressFocus.current = true;
      origin.current?.focus();
      suppressFocus.current = false;
    }
    wasOpen.current = isOpen;
  }, [isOpen, isAvailable, onOpenChange, session, interaction]);

  // Explicit navigation opens the panel; ordinary focus/click keeps the text caret in place.
  function openInput(input: HTMLInputElement, navigate = false) {
    if (!isAvailable || !interaction.canInteract()) {
      return;
    }
    origin.current = input;
    setFocusPopup(navigate);
    if (navigate && isOpen) {
      popup.current?.querySelector<HTMLElement>("[tabindex='0']")?.focus();
    }
    request(true);
  }
  function onInputFocus(input: HTMLInputElement) {
    origin.current = input;
    if (openOnFocus && !suppressFocus.current) {
      pointerFocusOpened.current = pointerStarted.current;
      openInput(input);
    }
  }
  function onInputKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.altKey && event.key === "ArrowDown") {
      event.preventDefault();
      openInput(event.currentTarget, true);
    } else if (event.key === "Escape" && (isOpen || session?.hasPending())) {
      // A closed editor without pending edits leaves Escape to parent dialogs.
      event.preventDefault();
      event.stopPropagation();
      if (!isOpen && interaction.canInteract()) {
        session?.cancel();
      }
      request(false, true, undefined, true);
    } else if (event.key === "Enter" && (isOpen || session?.hasPending())) {
      event.preventDefault();
      if (!event.nativeEvent.isComposing) {
        session?.confirm();
      }
    }
  }
  const onPopoverOpenChange: NonNullable<ComponentProps<typeof Popover>["onOpenChange"]> = (
    next,
    details,
  ) => {
    const target = details.event.target;
    const nextFocus =
      details.event instanceof globalThis.FocusEvent ? details.event.relatedTarget : null;
    if (
      !next &&
      ((details.reason === "outside-press" &&
        target instanceof Node &&
        root.current?.contains(target)) ||
        (details.reason === "focus-out" &&
          nextFocus instanceof Node &&
          root.current?.contains(nextFocus)))
    ) {
      details.cancel();
      return;
    }
    const isEscape = details.reason === "escape-key";
    request(next, isEscape, details.event, isEscape);
  };
  // Popup focus transitions never mark the native field blurred or close a sibling endpoint.
  function onCompoundBlur(event: FocusEvent<HTMLElement>) {
    const next = event.relatedTarget;
    if (next instanceof Node && (root.current?.contains(next) || popup.current?.contains(next))) {
      return;
    }
    if (interaction.canInteract()) {
      onBlur();
    }
    request(false, false, event.nativeEvent);
  }
  // Pointer focus and its following click are one opening request, even if a parent ignores it.
  function onInputClick(input: HTMLInputElement) {
    if (!pointerFocusOpened.current) {
      openInput(input);
    }
    pointerStarted.current = false;
    pointerFocusOpened.current = false;
  }
  return {
    isOpen,
    focusPopup,
    root,
    popup,
    attachPopup,
    origin,
    attachInput: (element: HTMLInputElement | null) => {
      origin.current = element;
    },
    request,
    openInput,
    onInputFocus,
    onInputClick,
    onInputPointerDown: () => {
      pointerStarted.current = true;
      pointerFocusOpened.current = false;
    },
    onInputKeyDown,
    onPopoverOpenChange,
    onCompoundBlur,
    prepareTrigger: () => setFocusPopup(true),
  };
}
