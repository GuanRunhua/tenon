// Composite groups focus their first operable choice, then action, then their programmatic container.
export function focusFormControl(control: HTMLElement, options?: FocusOptions) {
  if (control.closest("[hidden], [inert]") || control.matches(":disabled")) {
    return false;
  }
  const target = control.hasAttribute("data-form-composite")
    ? (control.querySelector<HTMLElement>(
        '[data-option]:not([aria-disabled="true"]):not([data-disabled])',
      ) ??
      control.querySelector<HTMLElement>(
        '[data-action]:not([disabled]):not([aria-disabled="true"]):not([data-disabled])',
      ) ??
      control)
    : control;
  target.focus(options);
  return target.ownerDocument.activeElement === target;
}
