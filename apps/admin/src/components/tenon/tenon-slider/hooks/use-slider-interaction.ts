import { useLayoutEffect, useMemo, useSyncExternalStore } from "react";

import { createSliderInteraction } from "../utils/slider-interaction.util.ts";
import type { SliderInteractionProps } from "../utils/slider-interaction.util.ts";

// The native document gesture is an external lifetime; prop echoes confirm its accepted writes.
export function useSliderInteraction(props: SliderInteractionProps) {
  const domain = `${props.range}/${props.min}/${props.max}/${props.step}/${props.disabled}`;
  const owner = useMemo(() => createSliderInteraction(domain), [domain]);
  useSyncExternalStore(owner.subscribe, owner.getSnapshot, owner.getSnapshot);
  useLayoutEffect(() => {
    owner.mount();
    const interrupt = () => owner.retire(true);
    window.addEventListener("blur", interrupt);
    return () => {
      owner.unmount();
      window.removeEventListener("blur", interrupt);
    };
  }, [owner]);
  useLayoutEffect(() => owner.observe(props));
  return owner;
}
