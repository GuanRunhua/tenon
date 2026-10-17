import { useRef } from "react";
import type { FocusEvent, MouseEvent } from "react";

// A searchable single field selects its whole input text as it gains focus, as MUI Autocomplete's
// `selectOnFocus` does, so typing replaces the chosen label and searches from the start; the arrow
// keys and later presses edit the text as usual, and the field value is untouched. The input takes
// the returned handlers, which select nothing while `isEnabled` is false.
export function useSelectTextOnFocus(isEnabled: boolean) {
  // Set by a press on the unfocused input. The browser focuses the input during that press and
  // then places the caret where it lands, so that press selects the text once it clicks.
  const isFocusingPressRef = useRef(false);
  // Set when the window took focus away while the input stayed the page's focused element: coming
  // back is not a new focus, so the caret or selection the browser restores stays.
  const isWindowAwayRef = useRef(false);
  return {
    onMouseDown: (event: MouseEvent<HTMLInputElement>) => {
      const input = event.currentTarget;
      isFocusingPressRef.current = isEnabled && input !== input.ownerDocument.activeElement;
    },
    onFocus: (event: FocusEvent<HTMLInputElement>) => {
      const isWindowReturn = isWindowAwayRef.current;
      isWindowAwayRef.current = false;
      if (isEnabled && !isWindowReturn && !isFocusingPressRef.current) {
        event.currentTarget.select();
      }
    },
    onClick: (event: MouseEvent<HTMLInputElement>) => {
      if (!isFocusingPressRef.current) {
        return;
      }
      isFocusingPressRef.current = false;
      const input = event.currentTarget;
      // Text the press selected by dragging stays selected.
      if (input.selectionStart === input.selectionEnd) {
        input.select();
      }
    },
    onBlur: (event: FocusEvent<HTMLInputElement>) => {
      const input = event.currentTarget;
      isFocusingPressRef.current = false;
      isWindowAwayRef.current = input === input.ownerDocument.activeElement;
    },
  };
}
