// Base UI defers a modal popup's initial focus to a frame; a ref callback moves focus into the popup
// before it hides the focused trigger, such as a menu's or the settings sheet's.
export function focusPopupOnMount(element: HTMLDivElement | null) {
  element?.focus({ preventScroll: true });
}
