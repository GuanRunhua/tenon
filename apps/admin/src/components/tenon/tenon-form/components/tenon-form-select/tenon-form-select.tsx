import { Combobox as ComboboxPrimitive } from "@base-ui/react/combobox";
import { RiCloseLine } from "@remixicon/react";
import type { QueryKey } from "@tanstack/react-query";
import { cn } from "cn";
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import type {
  CSSProperties,
  FocusEvent,
  KeyboardEvent as ReactKeyboardEvent,
  ReactNode,
} from "react";
import { useTranslation } from "react-i18next";

import { LOADING_DELAY_MS } from "#/components/feedback/loading/constants/loading.constants.ts";
import { TenonMatchHighlight } from "#/components/tenon/tenon-match-highlight/tenon-match-highlight.tsx";
import { SelectName } from "#/components/tenon/tenon-select-overflow/components/select-name/select-name.tsx";
import { TenonSelectOverflow } from "#/components/tenon/tenon-select-overflow/tenon-select-overflow.tsx";
import {
  getSelectValueKey,
  getSelectValueReference,
} from "#/components/tenon/tenon-select-overflow/utils/select-value.util.ts";
import { Button } from "#/components/ui/button.tsx";
import {
  Combobox,
  ComboboxChip,
  ComboboxChips,
  ComboboxChipsInput,
  ComboboxContent,
  ComboboxItem,
  ComboboxList,
  ComboboxTrigger,
  useComboboxAnchor,
} from "#/components/ui/combobox.tsx";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "#/components/ui/input-group.tsx";

import { useTenonFormConfig } from "../../hooks/use-tenon-form-config.ts";
import { useTenonFormInteraction } from "../../hooks/use-tenon-form-scope.ts";
import type {
  MultipleSelectFieldName,
  SelectFieldName,
  SelectOptionValue,
  TenonFormFieldBinding,
  TenonFormSelectOption,
  TenonFormSelectRenderOptionContext,
  TenonFormSelectSelectedOptions,
  TenonFormSelectSource,
} from "../../types/tenon-form-fields.types.ts";
import { isSelectFieldValue, isSelectOptionValue } from "../../utils/field-value.util.ts";
import type { TenonControlAssociations } from "../tenon-form-field/tenon-form-field.tsx";
import { SelectNameRetry } from "./components/select-name-retry/select-name-retry.tsx";
import { SelectNameStatus } from "./components/select-name-status/select-name-status.tsx";
import { SelectRetryRow } from "./components/select-retry-row/select-retry-row.tsx";
import { SelectStatus } from "./components/select-status/select-status.tsx";
import { SelectVirtualList } from "./components/select-virtual-list/select-virtual-list.tsx";
import type {
  SelectVirtualListHandle,
  SelectVirtualRowProps,
} from "./components/select-virtual-list/select-virtual-list.tsx";
import { SELECT_RETRY_ROW } from "./constants/tenon-form-select.constants.ts";
import { useNextPageTrigger } from "./hooks/use-next-page-trigger.ts";
import { useSelectSource } from "./hooks/use-select-source.ts";
import { useSelectTextOnFocus } from "./hooks/use-select-text-on-focus.ts";
import { useSelectedNames } from "./hooks/use-selected-names.ts";
import type {
  SelectKnownOptions,
  SelectList,
  SelectMode,
  SelectRetryRowValue,
} from "./types/tenon-form-select.types.ts";
import {
  filterSelectOptions,
  getOptionText,
  isRetryRow,
  readSelectedValues,
} from "./utils/select-option.util.ts";

// `Option` is the field's option type with any fields its options add, which only the menu rows'
// renderer reads; names, tags and read-only display use the base option.
type SelectComboboxProps<
  Model,
  Name extends SelectFieldName<Model> | MultipleSelectFieldName<Model>,
  Option extends TenonFormSelectOption<SelectOptionValue<Model, Name>>,
> = {
  field: TenonFormFieldBinding<Model, Name>;
  controlProps: TenonControlAssociations;
  mode: SelectMode<SelectOptionValue<Model, Name>>;
  options: readonly Option[] | undefined;
  selectedOptions: TenonFormSelectSelectedOptions<SelectOptionValue<Model, Name>> | undefined;
  knownOptions: SelectKnownOptions<SelectOptionValue<Model, Name>>;
  showSearch: boolean;
  placeholder: string | undefined;
  autoFocus: boolean | undefined;
  renderOption:
    | ((option: Option, context: TenonFormSelectRenderOptionContext) => ReactNode)
    | undefined;
  // Whether the field shows a label, which then names its Clear and "+n" buttons.
  hasLabel: boolean;
};
// The menu's open state and search text, which closing clears without touching the selection, and
// whether the open menu renders its list through TanStack Virtual.
type SelectBrowsing = {
  isOpen: boolean;
  search: string;
  isVirtual: boolean;
  setIsOpen: (isOpen: boolean) => void;
  setSearch: (search: string) => void;
};

// Binds one field to the shadcn Combobox: an input for one value, chips for several. Static
// options filter at once as the user types; an async source searches through the module API. A
// virtual list comes from the field, else from the Form or Provider `select.virtual`.
export function TenonFormSelect<
  Model,
  Name extends SelectFieldName<Model> | MultipleSelectFieldName<Model>,
  Option extends TenonFormSelectOption<SelectOptionValue<Model, Name>>,
  PageParam,
  QueryFnData,
  QueryError,
  QueryData,
  QueryKeyType extends QueryKey,
>({
  source,
  virtual,
  ...props
}: SelectComboboxProps<Model, Name, Option> & {
  virtual: boolean | undefined;
  source:
    | TenonFormSelectSource<Option, PageParam, QueryFnData, QueryError, QueryData, QueryKeyType>
    | undefined;
}) {
  const config = useTenonFormConfig();
  const interaction = useTenonFormInteraction();
  const [isOpen, setIsOpen] = useState(false);
  const [search, setSearch] = useState("");
  if ((!interaction.isActive || interaction.isLocked) && isOpen) {
    setIsOpen(false);
  }
  const isVirtualDeclared = virtual ?? config.select.virtual;
  // The list mode is read as the menu opens, so a changed declaration applies from the next
  // opening and an open menu keeps its rows.
  const [isVirtual, setIsVirtual] = useState(isVirtualDeclared);
  const browsing = {
    isOpen: isOpen && interaction.isActive && !interaction.isLocked,
    search: props.showSearch ? search : "",
    isVirtual,
    setIsOpen: (nextIsOpen: boolean) => {
      if (nextIsOpen) {
        setIsVirtual(isVirtualDeclared);
      }
      setIsOpen(nextIsOpen);
    },
    setSearch,
  };
  if (source) {
    return (
      <SourceList source={source} search={browsing.search} isOpen={isOpen}>
        {(list) => <SelectCombobox {...props} browsing={browsing} list={list} />}
      </SourceList>
    );
  }
  const options = filterSelectOptions(props.options ?? [], browsing.search);
  const query = browsing.search.trim();
  return (
    <SelectCombobox
      {...props}
      browsing={browsing}
      list={{
        options,
        search: query,
        status: options.length === 0 ? "empty" : null,
        hasSearch: query !== "",
        retry: undefined,
        isRetrying: false,
        loadNextPage: undefined,
      }}
    />
  );
}

// Hooks cannot be conditional, so an async source observes its pages in this child.
function SourceList<
  Option extends TenonFormSelectOption<unknown>,
  PageParam,
  QueryFnData,
  QueryError,
  QueryData,
  QueryKeyType extends QueryKey,
>({
  source,
  search,
  isOpen,
  children,
}: {
  source: TenonFormSelectSource<
    Option,
    PageParam,
    QueryFnData,
    QueryError,
    QueryData,
    QueryKeyType
  >;
  search: string;
  isOpen: boolean;
  children: (list: SelectList<Option>) => ReactNode;
}) {
  return children(useSelectSource(source, { search, isOpen }));
}

// The Combobox itself. Tenon owns the selection, items, filtering, search text and open state;
// the control slot spreads first, so its other Root props apply while Tenon's always win, and its
// change callbacks run first, where cancelling keeps the model unchanged.
function SelectCombobox<
  Model,
  Name extends SelectFieldName<Model> | MultipleSelectFieldName<Model>,
  Option extends TenonFormSelectOption<SelectOptionValue<Model, Name>>,
>({
  field,
  controlProps,
  mode,
  options,
  selectedOptions,
  knownOptions,
  showSearch,
  placeholder,
  autoFocus,
  renderOption,
  hasLabel,
  browsing,
  list,
}: SelectComboboxProps<Model, Name, Option> & {
  browsing: SelectBrowsing;
  list: SelectList<Option>;
}) {
  const { t } = useTranslation(["common"]);
  const interaction = useTenonFormInteraction();
  // The menu takes the whole control's edges: the input group of a single field, or the chips box.
  const controlAnchor = useComboboxAnchor();
  const inputRef = useRef<HTMLInputElement>(null);
  const clearTextId = useId();
  const virtualListRef = useRef<SelectVirtualListHandle>(null);
  const { setListElement, handleListScroll } = useNextPageTrigger(list.loadNextPage);
  // The open menu's list, read when a typed search highlights its first row.
  const listElementRef = useRef<HTMLElement | null>(null);
  const handleListElement = useCallback(
    (element: HTMLElement | null) => {
      listElementRef.current = element;
      setListElement(element);
    },
    [setListElement],
  );
  // The typed text whose rows have had their first enabled row highlighted: once per search, so
  // the arrow keys and the pointer move on from there without being pulled back.
  const autoHighlightedSearchRef = useRef<string>(undefined);
  // A searchable single field selects its text as it gains focus, so typing starts a new search
  // instead of extending the chosen label. A multiple field's input holds only the search, and a
  // pick-only field takes no typing.
  const textSelection = useSelectTextOnFocus(!mode.isMultiple && showSearch);
  const values = readSelectedValues<Model, Name>(field.state.value, mode.isMultiple);
  const listByValue = new Map(list.options.map((option) => [option.value, option] as const));
  const staticByValue = new Map(options?.map((option) => [option.value, option] as const));
  // Keeps the name the list shows for a selected value through later searches and read-only
  // display; a chosen option is kept as it is chosen, before the menu closes and its search resets.
  function rememberOption(value: SelectOptionValue<Model, Name>) {
    const option = listByValue.get(value);
    if (option) {
      knownOptions.set(value, option);
    }
  }
  useEffect(() => {
    for (const value of values) {
      rememberOption(value);
    }
  });
  const names = useSelectedNames({
    values,
    findListOption: (value) => listByValue.get(value) ?? staticByValue.get(value),
    knownOptions,
    selectedOptions,
  });
  // A selected value's text: the option text or the name state, where an unnamed value adds its
  // short reference after `separator`.
  function getNameText(value: SelectOptionValue<Model, Name>, separator: string) {
    const name = names.getName(value);
    if (name.status === "known") {
      return getOptionText(name.option);
    }
    if (name.status === "loading") {
      return t("form.loadingName");
    }
    return `${t("form.nameUnavailable")}${separator}${getSelectValueReference(value)}`;
  }
  // The text a single input shows, with the dot an unnamed tag shows. The Combobox also asks for
  // the Retry row's text while listing its rows.
  function getValueText(value: SelectOptionValue<Model, Name> | SelectRetryRowValue) {
    return isRetryRow(value) ? t("form.retry") : getNameText(value, " · ");
  }
  // A remove button names its value as a screen reader reads the tag, without the tag's hidden
  // dot, such as "Remove Name unavailable …1a2b3c4d".
  function getRemoveText(value: SelectOptionValue<Model, Name>) {
    return getNameText(value, " ");
  }
  // The model takes only values this field offered or already held, and null when clearable.
  function writeValue(next: unknown) {
    if (!interaction.canInteract()) {
      return;
    }
    const offeredValues = new Set<unknown>([
      ...values,
      ...list.options.map((option) => option.value),
    ]);
    if (
      isSelectFieldValue<Model, Name>(next, {
        isMultiple: mode.isMultiple,
        isNullable: mode.isClearable,
        offeredValues,
      })
    ) {
      field.handleChange(next);
    }
  }
  function handleOpenChange(isOpen: boolean, details: ComboboxPrimitive.Root.ChangeEventDetails) {
    if (isOpen && !interaction.canInteract()) {
      details.cancel();
      return;
    }
    // Base UI closes on an Enter that presses no row, so the form can submit; the open menu keeps
    // that Enter instead, and handleInputKeyDown has already stopped the submission.
    if (!isOpen && details.reason === "none" && isEnterKey(details.event)) {
      details.cancel();
      return;
    }
    mode.slot?.onOpenChange?.(isOpen, details);
    if (details.isCanceled) {
      return;
    }
    // Choosing from a filtered multiple list keeps the menu open on the same search and rows.
    if (!isOpen && mode.isMultiple && details.reason === "item-press") {
      details.cancel();
      return;
    }
    browsing.setIsOpen(isOpen);
    if (!isOpen) {
      browsing.setSearch("");
    }
  }
  function handleInputValueChange(
    text: string,
    details: ComboboxPrimitive.Root.ChangeEventDetails,
  ) {
    // Escape only dismisses, and a pick-only field takes no typed text.
    if (details.reason === "escape-key" || (details.reason === "input-change" && !showSearch)) {
      details.cancel();
      return;
    }
    // Only typing searches; a selected label filling the input or a cleared input shows every row.
    browsing.setSearch(details.reason === "input-change" ? text : "");
    // Base UI scrolls a plain list back to its first row as the search changes; a virtual list
    // owns its scrolling, so it does the same itself.
    if (details.reason === "input-change") {
      virtualListRef.current?.scrollToTop();
    }
  }
  // The slot hears every highlight except the Retry row, which is no option. Arrow keys reaching
  // the last loaded option load the next page, and a virtual list keeps the highlighted row.
  function handleItemHighlighted(
    value: SelectOptionValue<Model, Name> | SelectRetryRowValue | undefined,
    details: ComboboxPrimitive.Root.HighlightEventDetails,
  ) {
    mode.slot?.onItemHighlighted?.(isRetryRow(value) ? undefined : value, details);
    virtualListRef.current?.highlight(
      value === undefined ? undefined : details.index,
      details.reason,
    );
    const lastOption = list.options.at(-1);
    if (details.reason === "keyboard" && lastOption && Object.is(value, lastOption.value)) {
      list.loadNextPage?.();
    }
  }
  // Pressing the Retry row reads the failed page again; cancelling the selection it would make
  // keeps it out of the model and the slot and the menu open.
  function pressRetryRow(details: ComboboxPrimitive.Root.ChangeEventDetails) {
    details.cancel();
    list.retry?.();
  }
  // While the menu is open, Enter belongs to it: Base UI then presses the highlighted row, and an
  // Enter that presses none neither submits the form nor closes the menu. A closed menu leaves
  // Enter to submit the form, as other inputs do.
  function handleInputKeyDown(event: ReactKeyboardEvent<HTMLInputElement>) {
    if (event.key === "Enter" && browsing.isOpen && !event.nativeEvent.isComposing) {
      event.preventDefault();
    }
  }
  // The name Retry beside the control leaves once pressed, so focus stays in the field on its
  // input, which focusing does not open.
  function retryNames() {
    names.retryFailedNames();
    inputRef.current?.focus();
  }
  // The menu's rows in order: the options, then the Retry row while a page waits for it.
  const rows: (SelectOptionValue<Model, Name> | SelectRetryRowValue)[] = list.options.map(
    (option) => option.value,
  );
  if (list.retry) {
    rows.push(SELECT_RETRY_ROW);
  }
  const rootProps = {
    name: controlProps.name,
    required: controlProps.required,
    disabled: controlProps.disabled,
    items: rows,
    filter: null,
    virtualized: browsing.isVirtual,
    open: browsing.isOpen,
    onOpenChange: handleOpenChange,
    onInputValueChange: handleInputValueChange,
    onItemHighlighted: handleItemHighlighted,
    itemToStringLabel: getValueText,
    // A typed search highlights its first row through the row's hover handler (highlightRow).
    highlightItemOnHover: true,
  };
  // Each Clear is named "Clear" plus the field's label, whose text is kept even when it is rich
  // content; a field without a label falls back to "Clear selection".
  const clearName = hasLabel
    ? { "aria-labelledby": `${clearTextId} ${controlProps["aria-labelledby"]}` }
    : { "aria-label": t("form.clearSelection") };
  const clearText = mode.isClearable && hasLabel && (
    <span id={clearTextId} hidden>
      {t("form.clear")}
    </span>
  );
  const inputProps = {
    id: controlProps.id,
    "aria-labelledby": controlProps["aria-labelledby"],
    "aria-describedby": controlProps["aria-describedby"],
    "aria-invalid": controlProps["aria-invalid"],
    "aria-required": controlProps["aria-required"],
    disabled: controlProps.disabled,
    // A pick-only field keeps the input for keyboard browsing and the accessible name, without the
    // text cursor and caret of a field that takes typing. A held workflow lock stops search text too.
    readOnly: !showSearch || controlProps.readOnly,
    className: cn(!showSearch && "cursor-default caret-transparent"),
    autoFocus,
    onKeyDown: handleInputKeyDown,
    onMouseDown: textSelection.onMouseDown,
    onFocus: textSelection.onFocus,
    onClick: textSelection.onClick,
    onBlur: (event: FocusEvent<HTMLInputElement>) => {
      textSelection.onBlur(event);
      field.handleBlur();
    },
  };
  const isAtLimit =
    mode.isMultiple &&
    mode.maxSelectedCount !== undefined &&
    values.length >= mode.maxSelectedCount;
  // A disabled option cannot be chosen, and at maxSelectedCount only the selected rows stay
  // available, for removal.
  function isOptionDisabled(option: Option) {
    return option.disabled === true || (isAtLimit && !values.includes(option.value));
  }
  // The rendered row at an index: a plain list renders every row in order, a virtual list only
  // the rows near view, each marked with its index.
  function findRowElement(index: number) {
    const listElement = listElementRef.current;
    if (!listElement) {
      return null;
    }
    return browsing.isVirtual
      ? listElement.querySelector(`[data-index="${index}"]`)
      : listElement.querySelectorAll('[role="option"]').item(index);
  }
  // Highlights a row through Base UI's own list navigation. Base UI offers no highlight setter and
  // its Combobox ignores a row's focus, so the row hears the pointer move that highlights a row
  // under the pointer, moved so WebKit does not take it for a resting pointer. The input's active
  // descendant, Enter and the arrow keys then start from that row while focus stays in the input.
  // The move waits for a microtask, after the input event that changed the search has dropped its
  // highlight and after the follow-up render: a virtual list first keeps the row rendered and
  // scrolls to it, so a row outside its window exists by then.
  function highlightRow(index: number) {
    virtualListRef.current?.highlight(index, "none");
    queueMicrotask(() =>
      findRowElement(index)?.dispatchEvent(
        new MouseEvent("mousemove", { bubbles: true, movementX: 1 }),
      ),
    );
  }
  // A typed search highlights its first enabled row once rows answering it arrive: static rows at
  // once, a source's rows once its search settles, never rows of an older search or the Retry row.
  // Enter then picks that row. An empty search gets no highlight from Tenon. Base UI drops the
  // highlight on every edit of the text, so text without answering rows starts the record again:
  // a source's search typed away and back to its settled text before the wait ends, whose rows
  // return at once, is highlighted again.
  useLayoutEffect(() => {
    const typed = browsing.search;
    if (
      !browsing.isOpen ||
      typed.trim() === "" ||
      list.search !== typed.trim() ||
      list.options.length === 0
    ) {
      autoHighlightedSearchRef.current = undefined;
      return;
    }
    if (autoHighlightedSearchRef.current === typed) {
      return;
    }
    autoHighlightedSearchRef.current = typed;
    const index = list.options.findIndex((option) => !isOptionDisabled(option));
    if (index !== -1) {
      highlightRow(index);
    }
  });
  // A menu row's content marks the search its rows answer: the page's renderer decides for any
  // label, else a string label marks it by itself and a rich label renders as given. Tags, the
  // input text, "+n" and read-only display show labels without marks.
  function renderOptionContent(option: Option) {
    if (renderOption) {
      return renderOption(option, {
        search: list.search,
        highlight: (text) => <TenonMatchHighlight text={text} search={list.search} />,
      });
    }
    return typeof option.label === "string" ? (
      <TenonMatchHighlight text={option.label} search={list.search} />
    ) : (
      option.label
    );
  }
  // One menu row: the Retry row or an option. A virtual list adds the row's index, measuring ref
  // and position.
  function renderRow(
    value: SelectOptionValue<Model, Name> | SelectRetryRowValue,
    rowProps?: SelectVirtualRowProps,
  ) {
    if (isRetryRow(value)) {
      return <SelectRetryRow key={getRowKey(value)} {...rowProps} />;
    }
    const option = listByValue.get(value);
    return (
      option && (
        <ComboboxItem
          key={getRowKey(value)}
          {...rowProps}
          value={value}
          disabled={isOptionDisabled(option)}
          // Menu rows are 36px, as the Admin menus are; coarse pointers keep their 44px floor.
          className="min-h-9"
        >
          {renderOptionContent(option)}
        </ComboboxItem>
      )
    );
  }
  // The list is the menu's only scroll element; first-page feedback sits above it and later-page
  // feedback below it, while the Retry row is its last row. A virtual list renders the rows near
  // view and takes over the list's block padding.
  const menu = (
    <ComboboxContent anchor={controlAnchor}>
      <SelectStatus
        status={list.status}
        hasSearch={list.hasSearch}
        isRetrying={list.isRetrying}
        placement="list-block-start"
      />
      <ComboboxList
        ref={handleListElement}
        onScroll={handleListScroll}
        className={cn(browsing.isVirtual && "py-0")}
      >
        {browsing.isVirtual ? (
          <SelectVirtualList
            ref={virtualListRef}
            rows={rows}
            getRowKey={getRowKey}
            renderRow={renderRow}
          />
        ) : (
          (value: SelectOptionValue<Model, Name> | SelectRetryRowValue) => renderRow(value)
        )}
      </ComboboxList>
      <SelectStatus
        status={list.status}
        hasSearch={list.hasSearch}
        isRetrying={list.isRetrying}
        placement="list-block-end"
      />
    </ComboboxContent>
  );
  // Beside the control: the hidden Clear text, the name Retry and the names' live region.
  const fieldParts = (
    <>
      {clearText}
      {names.hasFailedNames && <SelectNameRetry onRetry={retryNames} />}
      <SelectNameStatus values={names.announcedValues} getName={names.getName} />
    </>
  );
  // A disabled field shows no Clear or tag remove buttons, like read-only display.
  const isClearShown = mode.isClearable && !controlProps.disabled;
  // Escape and deleting the text never clear, so keyboard users clear from here. A single field's
  // addon gives Clear its muted colour; the chips box has none, so the multiple Clear sets it.
  const clear = isClearShown && (
    <ComboboxPrimitive.Clear
      data-slot="combobox-clear"
      render={<InputGroupButton variant="ghost" size="icon-xs" />}
      {...clearName}
      tabIndex={0}
      className={mode.isMultiple ? "text-muted-foreground" : undefined}
    >
      <RiCloseLine className="pointer-events-none" />
    </ComboboxPrimitive.Clear>
  );
  // The chevron after Clear in both modes. The input already opens the menu from the keyboard, so
  // the chevron, which shares its name, serves pointers only and stays out of the Tab order.
  const chevron = (
    <InputGroupButton
      size="icon-xs"
      variant="ghost"
      // Base UI names the trigger a combobox until the input mounts; this one is never more than
      // a button.
      render={<ComboboxTrigger role="button" />}
      data-slot="input-group-button"
      className="data-pressed:bg-transparent"
      disabled={controlProps.disabled}
      aria-labelledby={controlProps["aria-labelledby"]}
      tabIndex={-1}
    />
  );
  if (!mode.isMultiple) {
    // A single field names its value as input text, which no element can wrap, so Loading cannot
    // hold it: while that name loads on its own, the text stays clear for Loading's delay and then
    // shows, as Loading reveals; a name a Retry press reads again shows at once.
    const firstValue = values.at(0);
    const firstName = firstValue === undefined ? undefined : names.getName(firstValue);
    const isNameTextDelayed = firstName?.status === "loading" && !firstName.isRetried;
    return (
      <div className="tenon-form-select flex items-start gap-2">
        <Combobox<SelectOptionValue<Model, Name>, false>
          {...mode.slot}
          {...rootProps}
          value={firstValue ?? null}
          onValueChange={(
            next: SelectOptionValue<Model, Name> | SelectRetryRowValue | null,
            details,
          ) => {
            if (isRetryRow(next)) {
              pressRetryRow(details);
              return;
            }
            // Escape only dismisses, and deleting the typed text edits the search: neither clears.
            if (details.reason === "escape-key" || details.reason === "input-clear") {
              details.cancel();
              return;
            }
            mode.slot?.onValueChange?.(next, details);
            if (details.isCanceled) {
              return;
            }
            if (next !== null) {
              rememberOption(next);
            }
            writeValue(next);
          }}
        >
          {/* ComboboxInput's own trigger and clear have no accessible names, so the group is
              composed here with named ones; the chevron stays beside Clear once a value is set. */}
          <InputGroup ref={controlAnchor} className="min-w-0 flex-1">
            <ComboboxPrimitive.Input
              {...inputProps}
              ref={inputRef}
              render={<InputGroupInput />}
              placeholder={placeholder}
              className={cn(
                inputProps.className,
                isNameTextDelayed && "animate-tn-loading-text-reveal",
              )}
              style={isNameTextDelayed ? LOADING_DELAY_STYLE : undefined}
            />
            <InputGroupAddon align="inline-end">
              {clear}
              {chevron}
            </InputGroupAddon>
          </InputGroup>
          {menu}
        </Combobox>
        {fieldParts}
      </div>
    );
  }
  const foldedValues = values.slice(mode.maxTagCount);
  return (
    <div className="tenon-form-select flex items-start gap-2">
      <Combobox
        {...mode.slot}
        {...rootProps}
        multiple
        value={values}
        onValueChange={(
          next: (SelectOptionValue<Model, Name> | SelectRetryRowValue)[],
          details,
        ) => {
          // The Retry row is pressed even at maxSelectedCount, and never joins the selection.
          if (next.some(isRetryRow)) {
            pressRetryRow(details);
            return;
          }
          // Escape only dismisses.
          if (details.reason === "escape-key") {
            details.cancel();
            return;
          }
          // maxSelectedCount blocks additions at the limit and keeps values already above it.
          if (isAtLimit && next.length > values.length) {
            details.cancel();
            return;
          }
          const chosen = next.filter(isSelectOptionValue<Model, Name>);
          mode.slot?.onValueChange?.(chosen, details);
          if (details.isCanceled) {
            return;
          }
          for (const value of chosen) {
            rememberOption(value);
          }
          writeValue(chosen);
        }}
      >
        <ComboboxChips ref={controlAnchor} className="min-w-0 flex-1">
          {values.slice(0, mode.maxTagCount).map((value) => (
            <ComboboxChip key={getSelectValueKey(value)} showRemove={false} className="max-w-full">
              <SelectName value={value} name={names.getName(value)} />
              {!controlProps.disabled && (
                <ComboboxPrimitive.ChipRemove
                  render={<Button variant="ghost" size="icon-xs" />}
                  className="-ml-1 opacity-50 hover:opacity-100"
                  data-slot="combobox-chip-remove"
                  aria-label={t("form.removeValue", { name: getRemoveText(value) })}
                >
                  <RiCloseLine className="pointer-events-none" />
                </ComboboxPrimitive.ChipRemove>
              )}
            </ComboboxChip>
          ))}
          {foldedValues.length > 0 && (
            <TenonSelectOverflow
              values={foldedValues}
              getName={names.getName}
              isDisabled={controlProps.disabled}
              labelId={hasLabel ? controlProps["aria-labelledby"] : undefined}
              removal={{
                getText: getRemoveText,
                onRemove: (removed) => {
                  writeValue(values.filter((value) => !Object.is(value, removed)));
                  // Removing the last folded value closes the list; focus returns to the input.
                  if (foldedValues.length === 1) {
                    inputRef.current?.focus();
                  }
                },
              }}
            />
          )}
          <ComboboxChipsInput
            {...inputProps}
            ref={inputRef}
            placeholder={values.length === 0 ? placeholder : undefined}
          />
          {/* Clear and the chevron stay together at the end of the box, as a single field's addon
              keeps them: the same buttons, icon size, colour, gap and Tab stops. */}
          <span data-select-actions="" className="ms-auto flex items-center gap-2">
            {clear}
            {chevron}
          </span>
        </ComboboxChips>
        {menu}
      </Combobox>
      {fieldParts}
    </div>
  );
}

// Loading's delay, for the single input text that reveals as Loading does.
const LOADING_DELAY_STYLE: CSSProperties & { "--loading-delay": string } = {
  "--loading-delay": `${LOADING_DELAY_MS}ms`,
};

// The keyboard event a change comes from, when that is an Enter press.
function isEnterKey(event: Event) {
  return event instanceof KeyboardEvent && event.key === "Enter";
}

// A row's React and measurement key: "retry" for the Retry row, typed value keys for options.
function getRowKey(value: unknown) {
  return isRetryRow(value) ? "retry" : getSelectValueKey(value);
}
