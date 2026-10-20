import { Slider } from "@base-ui/react/slider";

import { useSliderInteraction } from "./hooks/use-slider-interaction.ts";
import type { TenonSliderProps } from "./types/tenon-slider.types.ts";
import { formatSliderValue, validateSliderDomain } from "./utils/slider-value.util.ts";

// One native interaction engine serves ordinary controlled consumers and the Form adapter.
export function TenonSlider(props: TenonSliderProps) {
  const {
    value,
    range = false,
    min = 0,
    max = 100,
    step = 1,
    marks,
    formatValue = String,
    disabled = false,
    isInteractionBlocked = false,
  } = props;
  validateSliderDomain(min, max, step);
  const interaction = useSliderInteraction({
    value,
    range,
    min,
    max,
    step,
    disabled,
    isInteractionBlocked,
    onValueChange(next) {
      if (props.range) {
        if (typeof next !== "number") {
          props.onValueChange(next);
        }
      } else if (typeof next === "number") {
        props.onValueChange(next);
      }
    },
    onValueCommitted(next) {
      if (props.range) {
        if (typeof next !== "number") {
          props.onValueCommitted?.([next[0], next[1]]);
        }
      } else if (typeof next === "number") {
        props.onValueCommitted?.(next);
      }
    },
  });
  const values = typeof value === "number" ? [value] : value;
  const thumbs = props.range
    ? [
        { key: "lower", index: 0, value: props.value[0] },
        { key: "upper", index: 1, value: props.value[1] },
      ]
    : [{ key: "value", index: 0, value: props.value }];
  const thumbLabels = props.range ? props.thumbLabels : undefined;
  const labels = marks ?? [{ value: min }, { value: max }];

  return (
    <div
      className="tenon-slider"
      data-invalid={props["aria-invalid"] || undefined}
      data-interaction-blocked={isInteractionBlocked || undefined}
      onPointerDownCapture={interaction.beginPress}
      onTouchStartCapture={interaction.beginPress}
      onPointerUpCapture={interaction.complete}
      onTouchEndCapture={interaction.complete}
      onPointerCancelCapture={() => interaction.retire(true)}
      onTouchCancelCapture={() => interaction.retire(true)}
      onLostPointerCaptureCapture={interaction.lostCapture}
      onBlur={(event) => {
        if (
          !(event.relatedTarget instanceof Node) ||
          !event.currentTarget.contains(event.relatedTarget)
        ) {
          interaction.retire(true);
          props.onBlur?.();
        }
      }}
    >
      <Slider.Root
        key={interaction.getKey()}
        data-slot="slider"
        value={values}
        min={min}
        max={max}
        step={step}
        largeStep={step * 10}
        disabled={disabled}
        thumbAlignment="center"
        thumbCollisionBehavior="none"
        minStepsBetweenValues={0}
        onValueChange={interaction.change}
        onValueCommitted={interaction.committed}
      >
        <Slider.Control className="tenon-slider-control" data-slot="slider-control">
          <Slider.Track className="tenon-slider-track" data-slot="slider-track">
            <Slider.Indicator className="tenon-slider-range" data-slot="slider-range" />
          </Slider.Track>
          {thumbs.map(({ key, index, value: part }) => (
            <Slider.Thumb
              key={key}
              index={index}
              data-slot="slider-thumb"
              className={(state) =>
                `tenon-slider-thumb${state.dragging && state.activeThumbIndex === index && !interaction.isRetired() ? " is-dragging" : ""}`
              }
              aria-label={thumbLabels?.[index] ?? props["aria-label"]}
              aria-labelledby={thumbLabels ? undefined : props["aria-labelledby"]}
              aria-describedby={props["aria-describedby"]}
              getAriaValueText={(_formatted, current) => formatValue(current)}
              inputRef={(input) => {
                // Base UI forwards descriptions but owns aria-invalid only through its Field.
                if (input) {
                  input.dataset.option = "";
                  if (props.id) {
                    input.id = `${props.id}${index === 0 ? "" : `-${index}`}`;
                  }
                  if (props["aria-invalid"]) {
                    input.setAttribute("aria-invalid", "true");
                  } else {
                    input.removeAttribute("aria-invalid");
                  }
                }
              }}
            >
              <span className="tenon-slider-bubble" aria-hidden="true">
                {formatValue(part)}
              </span>
            </Slider.Thumb>
          ))}
        </Slider.Control>
      </Slider.Root>
      <output className="tenon-slider-readout">
        <span aria-hidden="true" className="tenon-slider-reservation">
          {formatSliderValue(range ? [min, max] : max, formatValue)}
        </span>
        <span>{formatSliderValue(value, formatValue)}</span>
      </output>
      <div className="tenon-slider-marks" aria-hidden="true">
        {labels.map((mark) => (
          <span
            key={mark.value}
            className={[
              mark.value === min ? "is-start" : "",
              mark.value === max ? "is-end" : "",
            ].join(" ")}
            style={{ left: `${((mark.value - min) / (max - min)) * 100}%` }}
          >
            <i />
            {mark.label ?? formatValue(mark.value)}
          </span>
        ))}
      </div>
    </div>
  );
}
