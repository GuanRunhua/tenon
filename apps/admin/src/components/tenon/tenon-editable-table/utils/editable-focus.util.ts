import { focusFormControl } from "#/components/tenon/tenon-form/utils/form-focus.util.ts";

// Connection alone does not make a hidden, held or disabled control a usable return target.
export function isEditableFocusTarget(
  element: HTMLElement | null | undefined,
): element is HTMLElement {
  if (
    !element?.isConnected ||
    element.matches(':disabled, [aria-disabled="true"]') ||
    element.closest('[hidden], [inert], [aria-hidden="true"]')
  ) {
    return false;
  }
  for (let ancestor: HTMLElement | null = element; ancestor; ancestor = ancestor.parentElement) {
    const style = getComputedStyle(ancestor);
    if (
      style.display === "none" ||
      style.visibility === "hidden" ||
      style.visibility === "collapse"
    ) {
      return false;
    }
  }
  return true;
}

export function hasOwnLazyControlPlaceholder(field: HTMLElement): boolean {
  for (const placeholder of field.querySelectorAll("[data-tenon-form-loading]")) {
    if (placeholder.closest("[data-form-field]") === field) {
      return true;
    }
  }
  return false;
}

// Returns the first editable field whose lazy control is still suspending ahead of any focusable
// control, so row entry can focus it once its chunk mounts instead of leaving focus on a later cell.
export function findPendingEditableEntryField(form: HTMLFormElement): HTMLElement | null {
  for (const field of form.querySelectorAll<HTMLElement>(
    '[data-slot="editable-table-field"] [data-form-field]',
  )) {
    const label = field.querySelector("label[for]");
    const control =
      label instanceof HTMLLabelElement
        ? form.ownerDocument.getElementById(label.htmlFor)
        : undefined;
    if (isEditableFocusTarget(control)) {
      return null;
    }
    if (hasOwnLazyControlPlaceholder(field)) {
      return field;
    }
  }
  return null;
}

export function focusEditableEntry(form: HTMLFormElement): boolean {
  for (const field of form.querySelectorAll<HTMLElement>(
    '[data-slot="editable-table-field"] [data-form-field]',
  )) {
    const label = field.querySelector("label[for]");
    const control =
      label instanceof HTMLLabelElement
        ? form.ownerDocument.getElementById(label.htmlFor)
        : undefined;
    if (
      isEditableFocusTarget(control) &&
      focusFormControl(control, { preventScroll: true, focusVisible: true })
    ) {
      control.scrollIntoView?.({ block: "nearest", inline: "nearest" });
      return true;
    }
  }
  return false;
}

export function focusEditableExit(group: HTMLDivElement | null, id?: string): HTMLElement | null {
  if (!group) {
    return null;
  }
  const edit = [...group.querySelectorAll<HTMLButtonElement>("[data-editable-row-id]")].find(
    (button) => button.dataset.editableRowId === id,
  );
  const toolbar = group
    .closest('[data-slot="table-card"]')
    ?.querySelector('[data-slot="table-toolbar"]');
  const candidates = [
    edit,
    ...(toolbar?.querySelectorAll<HTMLElement>('button, input, [tabindex="0"]') ?? []),
    group,
  ];
  for (const target of candidates) {
    if (isEditableFocusTarget(target)) {
      target.focus({ preventScroll: true, focusVisible: true });
      if (target.ownerDocument.activeElement === target) {
        // The session's data region remounts on exit, resetting the table's own scroll position.
        target.scrollIntoView?.({ block: "nearest", inline: "nearest" });
        return target;
      }
    }
  }
  return null;
}
