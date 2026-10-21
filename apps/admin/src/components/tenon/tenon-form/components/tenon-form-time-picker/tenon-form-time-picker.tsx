import { RiCloseLine, RiTimeLine } from "@remixicon/react";
import type { DeepKeys, DeepValue, Updater } from "@tanstack/react-form";
import { useEffect, useEffectEvent, useImperativeHandle, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "#/components/ui/input-group.tsx";
import { Popover, PopoverContent, PopoverTrigger } from "#/components/ui/popover.tsx";

import { useTemporalPicker } from "../../hooks/use-temporal-picker.ts";
import { useTenonFormDraft } from "../../hooks/use-tenon-form-draft.ts";
import { useTenonFormInteraction, useTenonFormScope } from "../../hooks/use-tenon-form-scope.ts";
import type { TenonFormTimePickerProps, TimeUnit } from "../../types/tenon-form-time.types.ts";
import { getTimeValueIssue, isTimeFieldWrite, parseTime } from "../../utils/time-value.util.ts";
import type { TimeBounds, TimeIssue } from "../../utils/time-value.util.ts";
import type { TenonControlAssociations } from "../tenon-form-field/tenon-form-field.tsx";
import { TimePanel } from "../time-panel/time-panel.tsx";

type TimeState<Value> = { value: Value; meta: { isTouched: boolean } };
type TimeBinding<Model, Name extends DeepKeys<Model>> = {
  name: Name;
  form: { store: object };
  state: TimeState<DeepValue<Model, Name>>;
  store: {
    get: () => TimeState<DeepValue<Model, Name>>;
    subscribe: (listener: (state: TimeState<DeepValue<Model, Name>>) => void) => {
      unsubscribe: () => void;
    };
  };
  handleChange: (value: Updater<DeepValue<Model, Name>>) => void;
  handleBlur: () => void;
  validate: (cause: "change") => unknown;
  setMeta: (updater: <Meta extends { isTouched: boolean }>(previous: Meta) => Meta) => void;
  getMeta: () => { errorMap: { onSubmit?: unknown } };
  setErrorMap: (map: { onSubmit: string | undefined }) => void;
};

// Local text records unresolved edits only; the native field remains the clock's sole value owner.
export function TenonFormTimePicker<Model, Name extends DeepKeys<Model>>({
  field,
  controlProps,
  precision = "minute",
  bounds,
  getMessage,
  allowClear,
  slotProps,
  placeholder,
  autoFocus,
  ...opening
}: TenonFormTimePickerProps & {
  field: TimeBinding<Model, Name>;
  controlProps: TenonControlAssociations;
  bounds: TimeBounds;
  getMessage: (issue: TimeIssue) => string;
  allowClear: boolean;
}) {
  const { t } = useTranslation(["common"]);
  const { registerReset } = useTenonFormScope(field.form.store);
  const interaction = useTenonFormInteraction();
  const {
    isOpen,
    focusPopup,
    root: controlRoot,
    popup: popupElement,
    attachInput,
    request,
    onInputFocus,
    onInputClick,
    onInputPointerDown,
    onInputKeyDown,
    onPopoverOpenChange,
    onCompoundBlur,
    prepareTrigger,
  } = useTemporalPicker({
    ...opening,
    disabled: controlProps.disabled,
    onBlur: field.handleBlur,
  });
  const [text, setText] = useState<string | undefined>(undefined);
  const textRef = useRef<string | undefined>(undefined);
  const draftMessage = useRef<string | undefined>(undefined);
  const lastModel = useRef<unknown>(field.state.value);
  const lastWrite = useRef<{ value: unknown } | undefined>(undefined);
  const input = useRef<HTMLInputElement | null>(null);
  const { store, getMeta, setErrorMap, validate } = field;
  const { ref: slotRef, onClick, onPointerDown, ...attributes } = slotProps?.control ?? {};
  useImperativeHandle<HTMLInputElement | null, HTMLInputElement | null>(
    slotRef,
    () => input.current,
  );
  const display = text ?? (typeof field.state.value === "string" ? field.state.value : "");
  const notifyDraft = useTenonFormDraft(field, {
    hasDraft: () => draftMessage.current !== undefined,
    getError: () => draftMessage.current,
    reportDraft: () => setErrorMap({ onSubmit: draftMessage.current }),
  });

  // Retire only this control's draft error, preserving later native and business feedback.
  function clearDraft() {
    const message = draftMessage.current;
    draftMessage.current = undefined;
    textRef.current = undefined;
    if (message && getMeta().errorMap.onSubmit === message) {
      setErrorMap({ onSubmit: undefined });
    }
    setText(undefined);
    if (message !== undefined) {
      notifyDraft();
    }
  }
  const retire = useEffectEvent(() => {
    clearDraft();
    request(false);
  });
  useEffect(() => registerReset(() => retire()), [registerReset]);
  useEffect(() => {
    const subscription = store.subscribe((state) => {
      const changed = !Object.is(lastModel.current, state.value);
      const ownEcho =
        changed &&
        lastWrite.current !== undefined &&
        Object.is(lastWrite.current.value, state.value);
      lastModel.current = state.value;
      if (ownEcho) {
        lastWrite.current = undefined;
      }
      if ((changed && !ownEcho) || (draftMessage.current && !state.meta.isTouched)) {
        retire();
      }
    });
    return () => subscription.unsubscribe();
  }, [store]);
  useEffect(
    () => () => {
      if (draftMessage.current && getMeta().errorMap.onSubmit === draftMessage.current) {
        setErrorMap({ onSubmit: undefined });
      }
    },
    [store, getMeta, setErrorMap],
  );
  useEffect(() => {
    void validate("change");
  }, [validate, bounds.minimum, bounds.maximum, bounds.issue]);

  // Complete text and panel edits share one checked publication path, including bound-invalid clocks.
  function change(raw: string, isExplicitClear = false) {
    if (controlProps.disabled || !interaction.canInteract()) {
      return;
    }
    const current = store.get().value;
    if (!store.get().meta.isTouched) {
      field.setMeta((previous) => ({ ...previous, isTouched: true }));
    }
    const previousText = textRef.current;
    setText(raw);
    textRef.current = raw;
    const value = raw === "" ? null : parseTime(raw, precision);
    const isUnchangedAbsence =
      !isExplicitClear && raw === "" && (current === null || current === undefined);
    if (
      isUnchangedAbsence ||
      (value !== undefined && isTimeFieldWrite<Model, Name>(value, allowClear))
    ) {
      clearDraft();
      if (
        !isUnchangedAbsence &&
        !Object.is(current, value) &&
        isTimeFieldWrite<Model, Name>(value, allowClear)
      ) {
        lastWrite.current = { value };
        field.handleChange(value);
      }
      return;
    }
    draftMessage.current = getMessage(getTimeValueIssue(raw, precision, {}) ?? "invalid");
    setErrorMap({ onSubmit: draftMessage.current });
    if (previousText !== raw) {
      notifyDraft();
    }
  }
  // A capture handler may replace the clock before the panel acts; retain the current sibling units.
  function changePart(part: TimeUnit, unit: string) {
    if (controlProps.disabled || !interaction.canInteract()) {
      return;
    }
    const current = store.get().value;
    const clock = textRef.current ?? (typeof current === "string" ? current : "");
    const parts = clock.split(":");
    const column = ["hour", "minute", "second"].indexOf(part);
    const next = Array.from({ length: precision === "second" ? 3 : 2 }, (_, index) =>
      index === column ? unit : (parts[index] ?? ""),
    );
    change(next.join(":"));
  }
  return (
    <Popover open={isOpen} onOpenChange={onPopoverOpenChange}>
      <InputGroup ref={controlRoot} className="tenon-date-input" onBlur={onCompoundBlur}>
        <InputGroupInput
          {...attributes}
          {...controlProps}
          type="text"
          defaultValue={undefined}
          onInput={undefined}
          value={display}
          autoComplete={attributes.autoComplete ?? "off"}
          placeholder={placeholder ?? (precision === "second" ? "HH:mm:ss" : "HH:mm")}
          autoFocus={autoFocus ?? attributes.autoFocus}
          ref={(element) => {
            input.current = element;
            attachInput(element);
          }}
          onChange={(event) => change(event.currentTarget.value)}
          onFocus={(event) => onInputFocus(event.currentTarget)}
          onPointerDown={(event) => {
            onPointerDown?.(event);
            if (!event.defaultPrevented) {
              onInputPointerDown();
            }
          }}
          onClick={(event) => {
            onClick?.(event);
            if (!event.defaultPrevented) {
              onInputClick(event.currentTarget);
            }
          }}
          onKeyDown={onInputKeyDown}
        />
        <InputGroupAddon align="inline-end">
          {allowClear &&
            (display !== "" || (field.state.value !== null && field.state.value !== undefined)) && (
              <InputGroupButton
                type="button"
                size="icon-xs"
                disabled={controlProps.disabled}
                aria-label={t("form.time.clear")}
                onClick={() => {
                  if (!interaction.canInteract() || controlProps.disabled) {
                    return;
                  }
                  change("", true);
                  input.current?.focus();
                }}
              >
                <RiCloseLine aria-hidden="true" className="size-4" />
              </InputGroupButton>
            )}
          <PopoverTrigger
            render={
              <InputGroupButton
                type="button"
                size="icon-xs"
                disabled={controlProps.disabled}
                aria-label={t("form.time.open")}
              />
            }
            onClick={prepareTrigger}
          >
            <RiTimeLine aria-hidden="true" className="size-4" />
          </PopoverTrigger>
        </InputGroupAddon>
      </InputGroup>
      <PopoverContent
        ref={popupElement}
        anchor={controlRoot}
        align="start"
        className="max-h-(--available-height) w-52 max-w-[calc(100vw-2rem)] overflow-y-auto motion-reduce:data-open:animate-none motion-reduce:data-closed:animate-none"
        initialFocus={() =>
          focusPopup
            ? (popupElement.current?.querySelector<HTMLButtonElement>("button[tabindex='0']") ??
              false)
            : false
        }
        finalFocus={false}
        onBlur={onCompoundBlur}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.stopPropagation();
          }
        }}
      >
        <TimePanel
          value={display}
          precision={precision}
          disabled={controlProps.disabled}
          onChange={changePart}
        />
        {bounds.issue && (
          <p role="alert" className="text-sm text-destructive">
            {getMessage(bounds.issue)}
          </p>
        )}
      </PopoverContent>
    </Popover>
  );
}
