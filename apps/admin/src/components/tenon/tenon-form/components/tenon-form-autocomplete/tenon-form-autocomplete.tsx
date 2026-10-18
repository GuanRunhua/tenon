import { Autocomplete } from "@base-ui/react/autocomplete";
import { RiCloseLine } from "@remixicon/react";
import type { DeepValue } from "@tanstack/react-form";
import { cn } from "cn";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { ComboboxContent, ComboboxList } from "#/components/ui/combobox.tsx";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "#/components/ui/input-group.tsx";

import { useTenonFormInteraction, useTenonFormScope } from "../../hooks/use-tenon-form-scope.ts";
import type { TenonFormAutoCompleteProps } from "../../types/tenon-form-autocomplete.types.ts";
import type { TenonFormFieldBinding, TextFieldName } from "../../types/tenon-form-fields.types.ts";
import { isTextFieldValue } from "../../utils/field-value.util.ts";
import type { TenonControlAssociations } from "../tenon-form-field/tenon-form-field.tsx";

type AutoCompleteBinding<Model, Name extends TextFieldName<Model>> = TenonFormFieldBinding<
  Model,
  Name
> & {
  form: { store: object };
  store: {
    get: () => { value: DeepValue<Model, Name> };
    subscribe: (listener: (state: { value: DeepValue<Model, Name> }) => void) => {
      unsubscribe: () => void;
    };
  };
};

// Native list mode assists one free-text field; requests, result identity and filtering stay caller-owned.
export function TenonFormAutoComplete<Model, Name extends TextFieldName<Model>>({
  field,
  controlProps,
  items,
  loading = false,
  allowClear = false,
  slotProps,
  placeholder,
  autoComplete,
  maxLength,
  autoFocus,
}: TenonFormAutoCompleteProps & {
  field: AutoCompleteBinding<Model, Name>;
  controlProps: TenonControlAssociations;
}) {
  const { t } = useTranslation(["common"]);
  const { registerReset } = useTenonFormScope(field.form.store);
  const interaction = useTenonFormInteraction();
  const [isOpen, setIsOpen] = useState(false);
  const anchor = useRef<HTMLDivElement | null>(null);
  const popup = useRef<HTMLDivElement | null>(null);
  const lastModel = useRef<unknown>(field.state.value);
  const lastWrite = useRef<{ value: unknown } | undefined>(undefined);
  const isAvailable = !controlProps.disabled && interaction.isActive && !interaction.isLocked;
  if (!isAvailable && isOpen) {
    setIsOpen(false);
  }
  const root = slotProps?.root;
  const {
    onBlur,
    value: _value,
    defaultValue: _defaultValue,
    onChange: _onChange,
    onInput: _onInput,
    render: _render,
    children: _children,
    ...control
  } = slotProps?.control ?? {};
  const retire = useEffectEvent(() => setIsOpen(false));
  useEffect(() => registerReset(() => retire()), [registerReset]);
  useEffect(() => {
    const subscription = field.store.subscribe((state) => {
      const changed = !Object.is(lastModel.current, state.value);
      const ownEcho =
        changed &&
        lastWrite.current !== undefined &&
        Object.is(lastWrite.current.value, state.value);
      lastModel.current = state.value;
      if (ownEcho) {
        lastWrite.current = undefined;
      }
      if (changed && !ownEcho) {
        retire();
      }
    });
    return () => subscription.unsubscribe();
  }, [field.store]);

  return (
    <Autocomplete.Root<string>
      filter={root?.filter}
      locale={root?.locale}
      onItemHighlighted={root?.onItemHighlighted}
      items={loading ? [] : items}
      filteredItems={undefined}
      mode="list"
      inline={false}
      submitOnItemClick={false}
      openOnInputClick={false}
      autoHighlight={false}
      name={field.name}
      id={controlProps.id}
      disabled={controlProps.disabled}
      readOnly={false}
      required={controlProps.required}
      value={typeof field.state.value === "string" ? field.state.value : ""}
      defaultValue={undefined}
      open={isOpen && isAvailable}
      defaultOpen={undefined}
      onValueChange={(value, details) => {
        if (
          !isAvailable ||
          !interaction.canInteract() ||
          (loading && details.reason === "item-press")
        ) {
          details.cancel();
          return;
        }
        root?.onValueChange?.(value, details);
        if (details.isCanceled) {
          return;
        }
        if (!interaction.canInteract()) {
          details.cancel();
          return;
        }
        const current = field.store.get().value;
        if (isTextFieldValue<Model, Name>(value) && !Object.is(value, current)) {
          lastWrite.current = { value };
          field.handleChange(value);
        }
      }}
      onOpenChange={(open, details) => {
        if (open && (!isAvailable || !interaction.canInteract())) {
          details.cancel();
          return;
        }
        root?.onOpenChange?.(open, details);
        if (open && !interaction.canInteract()) {
          details.cancel();
          return;
        }
        if (!details.isCanceled) {
          setIsOpen(open);
        }
      }}
    >
      <InputGroup ref={anchor} className="tenon-date-input">
        <Autocomplete.Input
          {...control}
          {...controlProps}
          render={<InputGroupInput />}
          type="text"
          name={field.name}
          id={controlProps.id}
          onInput={undefined}
          placeholder={placeholder}
          autoComplete={autoComplete ?? "off"}
          maxLength={maxLength}
          autoFocus={autoFocus}
          onBlur={(event) => {
            onBlur?.(event);
            const next = event.relatedTarget;
            if (
              next instanceof Node &&
              (anchor.current?.contains(next) || popup.current?.contains(next))
            ) {
              return;
            }
            if (interaction.canInteract()) {
              field.handleBlur();
            }
          }}
        />
        {allowClear && (
          <InputGroupAddon align="inline-end">
            <Autocomplete.Clear
              render={<InputGroupButton type="button" size="icon-xs" />}
              aria-label={t("form.clear")}
            >
              <RiCloseLine aria-hidden="true" className="size-4" />
            </Autocomplete.Clear>
          </InputGroupAddon>
        )}
      </InputGroup>
      <ComboboxContent
        {...slotProps?.popup}
        ref={popup}
        anchor={anchor}
        className={cn(
          "motion-reduce:data-open:animate-none motion-reduce:data-closed:animate-none",
          slotProps?.popup?.className,
        )}
      >
        <Autocomplete.Status data-slot="autocomplete-status">
          {loading && (
            <p className="px-3 py-2 text-sm text-muted-foreground">
              {t("form.autocomplete.loading")}
            </p>
          )}
        </Autocomplete.Status>
        <Autocomplete.Empty data-slot="autocomplete-empty">
          {!loading && (
            <p className="px-3 py-2 text-sm text-muted-foreground">
              {t("form.autocomplete.empty")}
            </p>
          )}
        </Autocomplete.Empty>
        <ComboboxList>
          {(item: string) => (
            <Autocomplete.Item
              key={item}
              value={item}
              data-slot="combobox-item"
              className="flex min-h-9 cursor-default items-center rounded-md px-3 py-2 text-sm wrap-anywhere outline-none data-highlighted:bg-accent data-highlighted:text-accent-foreground"
            >
              {item}
            </Autocomplete.Item>
          )}
        </ComboboxList>
      </ComboboxContent>
    </Autocomplete.Root>
  );
}
