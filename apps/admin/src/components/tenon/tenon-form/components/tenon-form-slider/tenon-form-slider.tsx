import type { DeepKeys, DeepValue, Updater } from "@tanstack/react-form";
import { useLayoutEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import { TenonSlider } from "#/components/tenon/tenon-slider/tenon-slider.tsx";
import type {
  SliderValue,
  TenonSliderOptions,
} from "#/components/tenon/tenon-slider/types/tenon-slider.types.ts";
import { areSliderValuesEqual } from "#/components/tenon/tenon-slider/utils/slider-value.util.ts";

import { useTenonFormInteraction, useTenonFormScope } from "../../hooks/use-tenon-form-scope.ts";
import { createFieldRetirement } from "../../utils/field-retirement.util.ts";
import type { TenonControlAssociations } from "../tenon-form-field/tenon-form-field.tsx";
import { isSliderFieldValue } from "./utils/slider-field-value.util.ts";

type SliderState<Value> = { value: Value; meta: { isTouched: boolean } };
type SliderBinding<Model, Name extends DeepKeys<Model>> = {
  name: Name;
  form: { store: object };
  state: SliderState<DeepValue<Model, Name>>;
  store: {
    get: () => SliderState<DeepValue<Model, Name>>;
    subscribe: (listener: (state: SliderState<DeepValue<Model, Name>>) => void) => {
      unsubscribe: () => void;
    };
  };
  handleChange: (value: Updater<DeepValue<Model, Name>>) => void;
  handleBlur: () => void;
};

// Native ownership changes retire the old binding synchronously, before a captured event can write.
function createSliderBindingLifetime(
  scope: { store: object; name: string; revision: number },
  remount: () => void,
) {
  const retirement = createFieldRetirement();
  let isLive = false;
  return {
    ...scope,
    retirement,
    isLive: () => isLive,
    activate(this: void) {
      isLive = true;
    },
    deactivate(this: void) {
      isLive = false;
    },
    retire(this: void) {
      if (isLive) {
        isLive = false;
        remount();
      }
    },
  };
}

// The adapter owns only native field lifecycle and associations; TenonSlider owns interaction.
export function TenonFormSlider<Model, Name extends DeepKeys<Model>>({
  field,
  controlProps,
  range,
  thumbLabels,
  onValueCommitted,
  ...options
}: TenonSliderOptions & {
  field: SliderBinding<Model, Name>;
  controlProps: TenonControlAssociations;
  range: boolean;
  thumbLabels?: readonly [string, string];
  onValueCommitted?: (value: DeepValue<Model, Name>) => void;
}) {
  const { t } = useTranslation(["common"]);
  const interaction = useTenonFormInteraction();
  const { registerReset } = useTenonFormScope(field.form.store);
  const [revision, setRevision] = useState(0);
  const { store, name } = field;
  const lifetime = useMemo(
    () =>
      createSliderBindingLifetime({ store, name, revision }, () =>
        setRevision((value) => value + 1),
      ),
    [store, name, revision],
  );
  useLayoutEffect(() => {
    lifetime.activate();
    const initial = store.get();
    lifetime.retirement.observe(initial.value, initial.meta.isTouched);
    const subscription = store.subscribe((state) => {
      if (lifetime.retirement.observe(state.value, state.meta.isTouched)) {
        lifetime.retire();
      }
    });
    const unregister = registerReset(lifetime.retire);
    return () => {
      lifetime.deactivate();
      subscription.unsubscribe();
      unregister();
    };
  }, [store, lifetime, registerReset]);

  const value = field.state.value;
  if (!isSliderFieldValue<Model, Name>(value, range)) {
    throw new Error("TenonFormSlider requires an initialized number or exact two-number tuple");
  }
  function canWrite() {
    return (
      lifetime.isLive() &&
      !controlProps.readOnly &&
      !controlProps.disabled &&
      interaction.canInteract()
    );
  }
  function change(next: SliderValue) {
    if (!canWrite() || !isSliderFieldValue<Model, Name>(next, range)) {
      return;
    }
    const current = store.get().value;
    if (!isSliderFieldValue<Model, Name>(current, range) || areSliderValuesEqual(next, current)) {
      return;
    }
    lifetime.retirement.markOwn(next);
    field.handleChange(next);
  }
  function complete(next: SliderValue) {
    if (canWrite() && isSliderFieldValue<Model, Name>(next, range)) {
      onValueCommitted?.(next);
    }
  }
  const shared = {
    ...options,
    id: `${controlProps.id}-control`,
    "aria-labelledby": controlProps["aria-labelledby"],
    "aria-describedby": controlProps["aria-describedby"],
    "aria-invalid": controlProps["aria-invalid"],
    disabled: controlProps.disabled,
    isInteractionBlocked: controlProps.readOnly || interaction.isLocked || !interaction.isActive,
    onBlur: field.handleBlur,
    onValueChange: change,
    onValueCommitted: complete,
  };
  return (
    <div
      id={controlProps.id}
      role="group"
      data-form-composite=""
      data-form-control=""
      aria-labelledby={controlProps["aria-labelledby"]}
      aria-describedby={controlProps["aria-describedby"]}
      tabIndex={-1}
      // The field's control height, radius, resting border colour and text size; the slider draws
      // no box, so its stylesheet clears the border width, padding and fill.
      className="tenon-form-slider min-h-(--form-control-min-height,auto) rounded-(--form-control-radius,0px) border-(--form-control-border,currentcolor) text-(length:--form-control-font-size,1em)"
    >
      {typeof value === "number" ? (
        <TenonSlider key={revision} {...shared} value={value} />
      ) : (
        <TenonSlider
          key={revision}
          {...shared}
          range
          value={value}
          thumbLabels={thumbLabels ?? [t("form.slider.lower"), t("form.slider.upper")]}
        />
      )}
    </div>
  );
}
