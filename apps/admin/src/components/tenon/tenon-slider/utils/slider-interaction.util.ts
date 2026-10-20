import type { Slider } from "@base-ui/react/slider";
import { flushSync } from "react-dom";

import type { SliderValue } from "../types/tenon-slider.types.ts";
import { areSliderValuesEqual, parseSliderProposal } from "./slider-value.util.ts";

type Operation = {
  retired: boolean;
  pressing: boolean;
  releasing: boolean;
  completed: boolean;
  isClosing?: boolean;
  proposal?: SliderValue;
  accepted?: SliderValue;
};

export type SliderInteractionProps = {
  value: SliderValue;
  range: boolean;
  min: number;
  max: number;
  step: number;
  disabled: boolean;
  isInteractionBlocked: boolean;
  onValueChange: (value: number | [number, number]) => void;
  onValueCommitted: (value: SliderValue) => void;
};

// Notification bookkeeping wraps native interaction; it never computes movement or model values.
export function createSliderInteraction(domain: string) {
  let mounted = false;
  let revision = 0;
  let nativeRevision = 0;
  let current: SliderInteractionProps | undefined;
  let operation: Operation | undefined;
  let isWriting = false;
  const listeners = new Set<() => void>();

  function publish() {
    revision += 1;
    for (const listener of listeners) {
      listener();
    }
  }

  // A held lock retires without a DOM change; cancellation also removes native document listeners.
  function retire(remount: boolean) {
    if (operation && !operation.retired && !operation.completed) {
      operation.retired = true;
      if (remount) {
        nativeRevision += 1;
      }
      if (mounted) {
        publish();
      }
    }
  }

  // Normal touch has two native starts; all normal releases share this once-only notification.
  function complete() {
    if (!operation) {
      return;
    }
    operation.releasing = true;
    operation.pressing = false;
    if (
      mounted &&
      current &&
      !current.disabled &&
      !current.isInteractionBlocked &&
      !operation.retired &&
      !operation.completed &&
      operation.accepted !== undefined &&
      areSliderValuesEqual(operation.accepted, current.value)
    ) {
      operation.completed = true;
      current.onValueCommitted(current.value);
    }
    // React commits ordinary controlled updates at the event boundary. An unaccepted proposal
    // must expire there, so a later numerically equal external value cannot resurrect it.
    if (!operation.completed && !operation.retired && !operation.isClosing) {
      operation.isClosing = true;
      const closing = operation;
      queueMicrotask(() => {
        if (operation === closing && !closing.completed) {
          closing.retired = true;
          closing.proposal = undefined;
        }
      });
    }
  }

  return {
    getKey: () => `${domain}/${nativeRevision}`,
    getSnapshot: () => revision,
    subscribe(this: void, listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    mount(this: void) {
      mounted = true;
    },
    unmount(this: void) {
      mounted = false;
      if (operation) {
        operation.retired = true;
      }
    },
    observe(this: void, next: SliderInteractionProps) {
      if (next.isInteractionBlocked) {
        retire(false);
      }
      if (current && !areSliderValuesEqual(current.value, next.value)) {
        if (
          isWriting &&
          operation &&
          !operation.retired &&
          !operation.completed &&
          operation.proposal !== undefined &&
          areSliderValuesEqual(operation.proposal, next.value)
        ) {
          operation.accepted = next.value;
        } else {
          retire(true);
        }
      }
      current = next;
      if (operation?.releasing) {
        complete();
      }
    },
    beginPress(this: void) {
      if (
        current &&
        !current.disabled &&
        !current.isInteractionBlocked &&
        (!operation?.pressing || operation.retired || operation.completed)
      ) {
        operation = { retired: false, pressing: true, releasing: false, completed: false };
        publish();
      }
    },
    change(
      this: void,
      proposal: number | readonly number[],
      details: Slider.Root.ChangeEventDetails,
    ) {
      const before = current;
      // Flush earlier synchronous capture updates before attributing a native proposal.
      flushSync(() => {});
      if (!current || !before || !areSliderValuesEqual(before.value, current.value)) {
        details.cancel();
        return;
      }
      const next = parseSliderProposal(proposal, current.range);
      if (
        !mounted ||
        current.disabled ||
        current.isInteractionBlocked ||
        next === undefined ||
        areSliderValuesEqual(next, current.value) ||
        (operation?.retired && details.reason === "drag")
      ) {
        details.cancel();
        return;
      }
      if (details.reason === "keyboard" || details.reason === "input-change") {
        operation = { retired: false, pressing: false, releasing: false, completed: false };
      }
      if (!operation || operation.retired || operation.completed) {
        details.cancel();
        return;
      }
      operation.proposal = next;
      isWriting = true;
      const changeValue = current.onValueChange;
      try {
        // Acceptance is the prop committed by this callback, not a matching later external value.
        flushSync(() => {
          changeValue(next);
        });
      } finally {
        isWriting = false;
      }
      if (operation.retired || !areSliderValuesEqual(current.value, next)) {
        details.cancel();
        operation.proposal = operation.accepted;
        if (operation.accepted === undefined) {
          retire(false);
        }
      }
    },
    complete,
    retire,
    isRetired: () => operation?.retired ?? false,
    lostCapture(this: void) {
      if (!operation?.releasing) {
        retire(true);
      }
    },
    committed(
      this: void,
      _proposal: number | readonly number[],
      details: Slider.Root.CommitEventDetails,
    ) {
      if (details.event.type === "pointermove") {
        retire(true);
      } else {
        complete();
      }
    },
  };
}
