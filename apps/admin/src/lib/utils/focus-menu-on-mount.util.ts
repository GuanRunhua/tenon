// Base UI defers a menu's initial focus to a frame; a ref callback moves focus into the modal menu
// before it hides the focused trigger.
export function focusMenuOnMount(element: HTMLDivElement | null) {
  element?.focus({ preventScroll: true });
}
