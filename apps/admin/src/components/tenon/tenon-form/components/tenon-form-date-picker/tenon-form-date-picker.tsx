import { tz } from "@date-fns/tz";
import { RiArrowRightLine, RiCalendarLine, RiCloseLine } from "@remixicon/react";
import type { DeepKeys, DeepValue, Updater } from "@tanstack/react-form";
import { startOfMonth } from "date-fns";
import { useCallback, useEffect, useEffectEvent, useRef, useState } from "react";
import type { ReactNode, KeyboardEvent } from "react";
import { useTranslation } from "react-i18next";

import { Calendar } from "#/components/ui/calendar.tsx";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "#/components/ui/input-group.tsx";
import { Popover, PopoverContent, PopoverTrigger } from "#/components/ui/popover.tsx";

import type { useTenonDateConfig } from "../../hooks/use-tenon-date-config.ts";
import { useTenonFormInteraction, useTenonFormScope } from "../../hooks/use-tenon-form-scope.ts";
import type {
  DateFieldName,
  DateInputSlot,
  TenonFormDateProps,
} from "../../types/tenon-form-date.types.ts";
import {
  completeDateSeparator,
  formatCalendarDate,
  parseCanonicalDate,
  parseDateText,
} from "../../utils/date-format.util.ts";
import {
  createDateEdit,
  getDateBoundsIssue,
  getDateKey,
  isDateFieldWrite,
  readDateRange,
} from "../../utils/date-value.util.ts";
import type { DateBounds, DateIssue } from "../../utils/date-value.util.ts";
import type { TenonControlAssociations } from "../tenon-form-field/tenon-form-field.tsx";
import { TenonFormValueSymbol } from "../tenon-form-value-symbol/tenon-form-value-symbol.tsx";

type Endpoint = "from" | "to";
type DateName<Model> =
  | DateFieldName<Model, boolean, "date">
  | DateFieldName<Model, boolean, "string">;
type DateBinding<Model, Name extends DeepKeys<Model>> = {
  name: Name;
  form: { store: object };
  state: { value: DeepValue<Model, Name>; meta: { isTouched: boolean } };
  store: {
    subscribe: (
      listener: (state: { value: DeepValue<Model, Name>; meta: { isTouched: boolean } }) => void,
    ) => { unsubscribe: () => void };
  };
  handleChange: (value: Updater<DeepValue<Model, Name>>) => void;
  handleBlur: () => void;
  validate: (cause: "change") => unknown;
  setMeta: (updater: <Meta extends { isTouched: boolean }>(previous: Meta) => Meta) => void;
  getMeta: () => { errorMap: { onSubmit?: unknown } };
  setErrorMap: (map: { onSubmit: string | undefined }) => void;
};
type DateControlProps<Model, Name extends DeepKeys<Model>> = {
  field: DateBinding<Model, Name>;
  controlProps: TenonControlAssociations;
  config: ReturnType<typeof useTenonDateConfig>;
  bounds: DateBounds;
  getMessage: (issue: DateIssue) => string;
  isRange: boolean;
  valueType: "date" | "string";
  allowClear: boolean;
} & TenonFormDateProps<boolean>;

// One interaction owner serves both bound members; native fields remain the only model store.
export function TenonFormDatePicker<Model, Name extends DeepKeys<Model> & DateName<Model>>({
  field,
  controlProps,
  config,
  bounds,
  getMessage,
  isRange,
  valueType,
  allowClear,
  placeholder,
  autoFocus,
  slotProps,
}: DateControlProps<Model, Name>) {
  const { store, getMeta, setErrorMap, validate, name } = field;
  const draftIssue = useRef<DateIssue | undefined>(undefined);
  const draftMessage = useRef<string | undefined>(undefined);
  const { t } = useTranslation(["common"]);
  const { registerDraft } = useTenonFormScope(field.form.store);
  const interaction = useTenonFormInteraction();
  const [text, setText] = useState<Partial<Record<Endpoint, string>>>({});
  const textRef = useRef(text);
  const endpointIssues = useRef<Partial<Record<Endpoint, DateIssue>>>({});
  const [isOpen, setIsOpen] = useState(false);
  if ((!interaction.isActive || interaction.isLocked) && isOpen) {
    setIsOpen(false);
  }
  // Input clicks keep editing focus; explicit openers initialize native calendar navigation.
  const [shouldFocusCalendar, setShouldFocusCalendar] = useState(true);
  const isEditing = useRef(false);
  const isSelectingEnd = useRef(false);
  const lastWrite = useRef<unknown>(undefined);
  const lastModel = useRef<unknown>(field.state.value);
  const origin = useRef<HTMLElement | null>(null);
  const returnFocus = useRef(false);
  const controlRoot = useRef<HTMLDivElement | null>(null);
  const fromInput = useRef<HTMLInputElement | null>(null);
  const toInput = useRef<HTMLInputElement | null>(null);
  const popupElement = useRef<HTMLDivElement | null>(null);
  const [popup, setPopup] = useState<HTMLDivElement | null>(null);
  // Calendar mount autofocus needs the current DOM boundary before the popup state rerenders.
  const attachPopup = useCallback((element: HTMLDivElement | null) => {
    popupElement.current = element;
    setPopup(element);
  }, []);
  const [numberOfMonths, setNumberOfMonths] = useState(1);
  const today = parseCanonicalDate(
    getDateKey(new Date(), "date", config.issue ? "UTC" : config.timeZone),
  );
  const firstValue = isRange ? readDateRange(field.state.value)?.from : field.state.value;
  const firstKey = config.issue ? undefined : getDateKey(firstValue, valueType, config.timeZone);
  const [month, setMonth] = useState(() => parseCanonicalDate(firstKey) ?? today);
  const fromSlot = isRange ? slotProps?.fromInput : slotProps?.control;
  const fromBeforeInput = fromSlot?.onBeforeInput ?? fromSlot?.onBeforeInputCapture;
  const toBeforeInput =
    slotProps?.toInput?.onBeforeInput ?? slotProps?.toInput?.onBeforeInputCapture;

  // Reset/external hydration retire drafts; own native echoes and unrelated fields retain typing.
  useEffect(() => {
    const subscription = store.subscribe((state) => {
      const changed = !Object.is(lastModel.current, state.value);
      const ownEcho = changed && Object.is(lastWrite.current, state.value);
      lastModel.current = state.value;
      if (ownEcho) {
        lastWrite.current = undefined;
      }
      // shortcut: clearing touched also retires edits; prefer a dedicated native reset event if provided.
      if ((changed && !ownEcho) || (isEditing.current && !state.meta.isTouched)) {
        isEditing.current = false;
        isSelectingEnd.current = false;
        draftIssue.current = undefined;
        draftMessage.current = undefined;
        textRef.current = {};
        endpointIssues.current = {};
        setText({});
        returnFocus.current = false;
        setIsOpen(false);
      }
    });
    return () => subscription.unsubscribe();
  }, [store, draftIssue]);

  // Native submit preflight sees local invalid text, including while form-level async work waits.
  useEffect(
    () =>
      registerDraft(name, {
        getError: () => draftMessage.current,
        hasDraft: () => draftIssue.current !== undefined,
        reportDraft: () => {
          const issue = draftIssue.current;
          if (issue) {
            setErrorMap({ onSubmit: getMessage(issue) });
          }
        },
      }),
    [registerDraft, name, setErrorMap, draftIssue, getMessage],
  );
  useEffect(
    () => () => {
      if (draftMessage.current && getMeta().errorMap.onSubmit === draftMessage.current) {
        setErrorMap({ onSubmit: undefined });
      }
      draftIssue.current = undefined;
      returnFocus.current = false;
    },
    [store, draftIssue, getMeta, setErrorMap],
  );

  // Bounds changes revalidate native state without clearing/clamping the current value.
  useEffect(() => {
    void validate("change");
  }, [validate, bounds.minimum, bounds.maximum, bounds.issue]);

  // Render one logical month when two grids cannot fit the popup's actual available width.
  useEffect(() => {
    if (!popup || !isRange) {
      return;
    }
    const resize = () => {
      // Mirrors the stylesheet in root-relative units: 2rem cells (max(44px, 2.75rem) on coarse
      // pointers), 3.5rem of popup padding and month gap, and a 2rem viewport margin.
      const rem = Number.parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
      const viewport = window.innerWidth - 2 * rem;
      // Base UI reports 100vw until it has positioned the popup; only a measured px value narrows.
      const reported = getComputedStyle(popup).getPropertyValue("--available-width").trim();
      const available = reported.endsWith("px") ? Number.parseFloat(reported) : Number.NaN;
      const width = Math.min(viewport, Number.isFinite(available) ? available : viewport);
      const cell = window.matchMedia("(pointer: coarse)").matches
        ? Math.max(44, 2.75 * rem)
        : 2 * rem;
      const count = width >= cell * 14 + 3.5 * rem ? 2 : 1;
      if (count === 1) {
        const focusedKey = document.activeElement
          ?.closest("td[data-day]")
          ?.getAttribute("data-day");
        const focused = parseCanonicalDate(focusedKey);
        if (focused) {
          setMonth(startOfMonth(focused, { in: tz("UTC") }));
        }
      }
      setNumberOfMonths(count);
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(popup);
    window.addEventListener("resize", resize);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", resize);
    };
  }, [popup, isRange]);

  // Every edit marks touched, letting an equal-value native reset retire even popup-only state.
  function markEditing() {
    isEditing.current = true;
    if (!field.state.meta.isTouched) {
      field.setMeta((previous) => ({ ...previous, isTouched: true }));
    }
  }
  // Report new editing failures immediately so a pending native submit cannot use stale data.
  function reportIssue(issue: DateIssue | undefined) {
    draftIssue.current = issue;
    draftMessage.current = issue ? getMessage(issue) : undefined;
    setErrorMap({ onSubmit: draftMessage.current });
  }
  // Repairing one endpoint keeps the other endpoint's unresolved error active.
  function reportEndpointIssue(endpoint: Endpoint, issue: DateIssue | undefined) {
    endpointIssues.current[endpoint] = issue;
    reportIssue(endpointIssues.current.from ?? endpointIssues.current.to);
  }
  // Checked writes retain the declared model kind and approved nullable clear shape.
  function publish(value: unknown) {
    if (!interaction.canInteract()) {
      return;
    }
    if (isDateFieldWrite<Model, Name>(value, isRange, valueType, allowClear)) {
      lastWrite.current = value;
      field.handleChange(value);
    }
  }
  // Range endpoints are read from the one native object rather than a separate draft model.
  function getEndpointValue(endpoint: Endpoint) {
    return isRange ? readDateRange(field.state.value)?.[endpoint] : field.state.value;
  }
  // Preserve typed spelling until blur; otherwise format the unchanged native model. A malformed
  // string or Date shows as written; other kinds show empty and fail through field validation.
  function getDisplay(endpoint: Endpoint) {
    if (text[endpoint] !== undefined) {
      return text[endpoint];
    }
    const value = getEndpointValue(endpoint);
    if (value === null || value === undefined) {
      return "";
    }
    const key = config.issue ? undefined : getDateKey(value, valueType, config.timeZone);
    if (key && config.compiled) {
      return formatCalendarDate(key, config.compiled);
    }
    return typeof value === "string" || value instanceof Date ? String(value) : "";
  }
  // Only an edit crosses from a calendar day to an effective-zone native instant.
  function convert(key: string) {
    return valueType === "string" ? key : createDateEdit(key, config.timeZone);
  }
  // Complete valid text publishes immediately while invalid text keeps the previous value.
  function changeText(raw: string, endpoint: Endpoint) {
    markEditing();
    const next = { ...textRef.current, [endpoint]: raw };
    textRef.current = next;
    setText(next);
    if (!config.compiled || config.issue) {
      reportEndpointIssue(endpoint, "configuration");
      return;
    }
    // Erasing text over an endpoint that is already empty only discards the draft, even without
    // allowClear, which governs clearing an existing value.
    const current = getEndpointValue(endpoint);
    if (raw === "" && (current === null || current === undefined)) {
      reportEndpointIssue(endpoint, undefined);
      return;
    }
    if (raw === "" && allowClear) {
      const previous = readDateRange(field.state.value);
      publish(
        isRange
          ? {
              from: endpoint === "from" ? null : (previous?.from ?? null),
              to: endpoint === "to" ? null : (previous?.to ?? null),
            }
          : null,
      );
      reportEndpointIssue(endpoint, undefined);
      return;
    }
    const key = parseDateText(raw, config.compiled);
    if (!key) {
      reportEndpointIssue(endpoint, "invalid");
      return;
    }
    const boundsIssue = getDateBoundsIssue(key, bounds);
    if (boundsIssue) {
      reportEndpointIssue(endpoint, boundsIssue);
      return;
    }
    const value = convert(key);
    if (value === undefined) {
      reportEndpointIssue(endpoint, "unsupported");
      return;
    }
    const previous = readDateRange(field.state.value);
    reportEndpointIssue(endpoint, undefined);
    publish(
      isRange
        ? {
            from: endpoint === "from" ? value : (previous?.from ?? null),
            to: endpoint === "to" ? value : (previous?.to ?? null),
          }
        : value,
    );
  }
  // Tail typing in a fixed numeric format writes the completed text through the controlled value,
  // as an ordinary edit does. Browser Undo does not step back over that write.
  const completeSeparator = useEffectEvent(
    (event: InputEvent, element: HTMLInputElement, endpoint: Endpoint) => {
      const previous = element.value;
      if (
        !config.compiled ||
        config.issue ||
        event.defaultPrevented ||
        !event.cancelable ||
        event.inputType !== "insertText" ||
        event.isComposing ||
        typeof event.data !== "string" ||
        element.disabled ||
        element.readOnly ||
        element.ownerDocument.activeElement !== element ||
        element.selectionStart !== previous.length ||
        element.selectionEnd !== previous.length
      ) {
        return;
      }
      const completed = completeDateSeparator(previous, event.data, config.compiled);
      if (
        completed === previous + event.data ||
        (element.maxLength >= 0 && completed.length > element.maxLength)
      ) {
        return;
      }
      event.preventDefault();
      // A redundant typed separator is consumed without another write.
      if (completed !== previous) {
        changeText(completed, endpoint);
      }
    },
  );
  // Native beforeinput carries editing metadata that React's legacy textInput adapter omits.
  useEffect(() => {
    const detach = (["from", "to"] as const).flatMap((endpoint) => {
      const element = endpoint === "from" ? fromInput.current : toInput.current;
      // Canceling native beforeinput suppresses React's later textInput callback on this endpoint.
      if (!element || (endpoint === "from" ? fromBeforeInput : toBeforeInput)) {
        return [];
      }
      const beforeInput = (event: InputEvent) => completeSeparator(event, element, endpoint);
      element.addEventListener("beforeinput", beforeInput);
      return [() => element.removeEventListener("beforeinput", beforeInput)];
    });
    return () => detach.forEach((remove) => remove());
  }, [isRange, fromBeforeInput, toBeforeInput]);

  // Normalize valid spelling on blur and leave unresolved text available for correction.
  function blur(endpoint: Endpoint) {
    if (!draftIssue.current) {
      const next = { ...textRef.current };
      delete next[endpoint];
      textRef.current = next;
      setText(next);
    }
    field.handleBlur();
  }
  // Capture the originating control for Escape without stealing an outside interaction's focus.
  function openCalendar(element: HTMLElement, focusCalendar = true) {
    if (controlProps.disabled || !interaction.canInteract()) {
      return;
    }
    markEditing();
    origin.current = element;
    returnFocus.current = true;
    setShouldFocusCalendar(focusCalendar);
    if (isOpen) {
      return;
    }
    isSelectingEnd.current = false;
    const key = config.issue
      ? undefined
      : getDateKey(getEndpointValue("from"), valueType, config.timeZone);
    setMonth(parseCanonicalDate(key) ?? today);
    setIsOpen(true);
  }
  // Calendar clicks publish a half range then a sorted complete range, including same-day pairs.
  function selectDay(day: Date) {
    const key = getDateKey(day, "date", "UTC");
    if (
      !interaction.canInteract() ||
      !key ||
      controlProps.disabled ||
      config.issue ||
      getDateBoundsIssue(key, bounds)
    ) {
      return;
    }
    const value = convert(key);
    if (value === undefined) {
      reportIssue("unsupported");
      return;
    }
    textRef.current = {};
    endpointIssues.current = {};
    setText({});
    reportIssue(undefined);
    if (!isRange) {
      publish(value);
      setIsOpen(false);
      return;
    }
    const previous = readDateRange(field.state.value);
    const anchorKey = getDateKey(previous?.from, valueType, config.timeZone);
    if (!isSelectingEnd.current || !anchorKey) {
      publish({ from: value, to: null });
      isSelectingEnd.current = true;
    } else {
      publish(
        key < anchorKey ? { from: value, to: previous?.from } : { from: previous?.from, to: value },
      );
      isSelectingEnd.current = false;
      setIsOpen(false);
      field.handleBlur();
    }
  }
  // Endpoints share field feedback and keep distinct, fully labelled native input names.
  function renderInput(endpoint: Endpoint, slot: DateInputSlot | undefined) {
    const { ref, onClick, ...attributes } = slot ?? {};
    return (
      <InputGroupInput
        {...attributes}
        {...controlProps}
        ref={(element) => {
          if (endpoint === "from") {
            fromInput.current = element;
          } else {
            toInput.current = element;
          }
          if (typeof ref === "function") {
            return ref(element);
          } else if (ref) {
            ref.current = element;
          }
        }}
        id={endpoint === "from" ? controlProps.id : `${controlProps.id}-to`}
        name={isRange ? `${field.name}.${endpoint}` : field.name}
        aria-labelledby={
          isRange
            ? `${controlProps["aria-labelledby"]} ${controlProps.id}-${endpoint}-label`
            : controlProps["aria-labelledby"]
        }
        type="text"
        defaultValue={undefined}
        onInput={undefined}
        onFocus={undefined}
        required={controlProps.required}
        value={getDisplay(endpoint)}
        placeholder={placeholder ?? slot?.placeholder ?? config.compiled?.hint}
        autoFocus={endpoint === "from" ? (autoFocus ?? slot?.autoFocus) : slot?.autoFocus}
        autoComplete={slot?.autoComplete ?? "off"}
        onClick={(event) => {
          onClick?.(event);
          if (!event.defaultPrevented) {
            openCalendar(event.currentTarget, false);
          }
        }}
        onChange={(event) => changeText(event.currentTarget.value, endpoint)}
        onBlur={(event) => {
          blur(endpoint);
          const nextFocus = event.relatedTarget;
          // Text inputs are outside the popup's focus boundary; close only on real departure.
          if (
            isOpen &&
            nextFocus instanceof Node &&
            !controlRoot.current?.contains(nextFocus) &&
            !popupElement.current?.contains(nextFocus)
          ) {
            returnFocus.current = false;
            setIsOpen(false);
          }
        }}
        onKeyDown={(event) => {
          if (event.altKey && event.key === "ArrowDown") {
            event.preventDefault();
            openCalendar(event.currentTarget);
          }
          if (event.key === "Enter" && isOpen) {
            event.preventDefault();
          }
        }}
      />
    );
  }
  const range = readDateRange(field.state.value);
  const from = config.issue
    ? undefined
    : parseCanonicalDate(
        getDateKey(isRange ? range?.from : field.state.value, valueType, config.timeZone),
      );
  const to = config.issue
    ? undefined
    : parseCanonicalDate(getDateKey(range?.to, valueType, config.timeZone));
  const hasClearValue =
    isRange && range
      ? range.from !== null || range.to !== null
      : field.state.value !== null && field.state.value !== undefined;
  // DayPicker reads autoFocus on mount, so only switching opening intent restarts its focus state.
  const calendarKey = shouldFocusCalendar ? "navigation" : "editing";
  const calendar = {
    ...slotProps?.calendar,
    locale: config.locale,
    timeZone: "UTC",
    today,
    month,
    onMonthChange: setMonth,
    startMonth: parseCanonicalDate("0001-01-01"),
    endMonth: parseCanonicalDate("9999-12-01"),
    numberOfMonths: isRange ? numberOfMonths : 1,
    pagedNavigation: false,
    reverseMonths: false,
    defaultMonth: undefined,
    hidden: undefined,
    dateLib: undefined,
    components: undefined,
    onDayClick: undefined,
    onKeyDown: undefined,
    min: undefined,
    max: undefined,
    excludeDisabled: false,
    autoFocus: shouldFocusCalendar,
    disabled: (day: Date) => {
      const key = getDateKey(day, "date", "UTC");
      return (
        controlProps.disabled ||
        config.issue !== undefined ||
        !key ||
        getDateBoundsIssue(key, bounds) !== undefined
      );
    },
    onDayKeyDown: (day: Date, modifiers: { disabled?: boolean }, event: KeyboardEvent) => {
      if (event.key === "Enter") {
        event.preventDefault();
        if (!modifiers.disabled) {
          selectDay(day);
        }
      }
    },
  };
  return (
    <Popover
      open={isOpen && interaction.isActive && !interaction.isLocked}
      onOpenChange={(open, details) => {
        if (open) {
          return;
        }
        // Text inputs belong to this picker; their pointer/focus transitions keep its popup open.
        const target = details.event.target;
        const nextFocus = details.event instanceof FocusEvent ? details.event.relatedTarget : null;
        const isOwnInput = (element: EventTarget | null) =>
          element !== null && (element === fromInput.current || element === toInput.current);
        if (
          (details.reason === "outside-press" && isOwnInput(target)) ||
          (details.reason === "focus-out" && isOwnInput(nextFocus))
        ) {
          details.cancel();
          return;
        }
        returnFocus.current = details.reason === "escape-key";
        setIsOpen(false);
        field.handleBlur();
      }}
    >
      <InputGroup
        ref={controlRoot}
        className="tenon-date-input"
        role={isRange ? "group" : undefined}
        aria-labelledby={controlProps["aria-labelledby"]}
        aria-invalid={controlProps["aria-invalid"]}
      >
        {isRange && (
          <>
            <span id={`${controlProps.id}-from-label`} className="sr-only">
              {t("form.date.from")}
            </span>
            <span id={`${controlProps.id}-to-label`} className="sr-only">
              {t("form.date.to")}
            </span>
          </>
        )}
        {renderInput("from", isRange ? slotProps?.fromInput : slotProps?.control)}
        {isRange && (
          <>
            <RiArrowRightLine
              aria-hidden="true"
              className="size-4 shrink-0 text-muted-foreground"
            />
            {renderInput("to", slotProps?.toInput)}
          </>
        )}
        <InputGroupAddon align="inline-end">
          {allowClear &&
            (hasClearValue || Object.values(text).some((value) => value.length > 0)) && (
              <InputGroupButton
                type="button"
                size="icon-xs"
                disabled={controlProps.disabled}
                aria-label={t("form.date.clear")}
                onClick={() => {
                  markEditing();
                  textRef.current = {};
                  endpointIssues.current = {};
                  setText({});
                  reportIssue(undefined);
                  publish(isRange ? { from: null, to: null } : null);
                  fromInput.current?.focus();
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
                aria-label={t("form.date.open")}
              />
            }
            onClick={(event) => openCalendar(event.currentTarget)}
          >
            <RiCalendarLine aria-hidden="true" className="size-4" />
          </PopoverTrigger>
        </InputGroupAddon>
      </InputGroup>
      <PopoverContent
        ref={attachPopup}
        className="tenon-date-popup w-auto max-w-[calc(100vw-2rem)] p-2"
        anchor={controlRoot}
        align="start"
        initialFocus={shouldFocusCalendar}
        finalFocus={() => (returnFocus.current ? origin.current : false)}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.stopPropagation();
          }
        }}
      >
        {isRange ? (
          <Calendar
            key={calendarKey}
            {...calendar}
            mode="range"
            required
            selected={from ? { from, to } : undefined}
            onSelect={(_value, day) => selectDay(day)}
          />
        ) : (
          <Calendar
            key={calendarKey}
            {...calendar}
            mode="single"
            required
            selected={from}
            onSelect={(day) => {
              if (day) {
                selectDay(day);
              }
            }}
          />
        )}
        {(config.issue || bounds.issue) && (
          <p role="alert" className="px-2 text-sm text-destructive">
            {getMessage(config.issue ?? bounds.issue ?? "configuration")}
          </p>
        )}
      </PopoverContent>
    </Popover>
  );
}

// Read-only formatting uses the same projection and leaves raw custom renderer values untouched.
export function formatDateReadOnly(
  value: unknown,
  isRange: boolean,
  valueType: "date" | "string",
  config: ReturnType<typeof useTenonDateConfig>,
  invalidMessage: string,
): ReactNode {
  if (value === null || value === undefined) {
    return <TenonFormValueSymbol type="empty" />;
  }
  const display = (entry: unknown) => {
    if (entry === null || entry === undefined) {
      return <TenonFormValueSymbol type="empty" />;
    }
    const key = config.issue ? undefined : getDateKey(entry, valueType, config.timeZone);
    return key && config.compiled ? formatCalendarDate(key, config.compiled) : invalidMessage;
  };
  const range = readDateRange(value);
  if (isRange) {
    return range ? (
      <span>
        {display(range.from)} – {display(range.to)}
      </span>
    ) : (
      invalidMessage
    );
  }
  return display(value);
}
