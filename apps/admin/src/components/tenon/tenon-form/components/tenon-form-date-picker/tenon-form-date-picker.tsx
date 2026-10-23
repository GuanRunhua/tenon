import { tz } from "@date-fns/tz";
import { RiArrowRightLine, RiCalendarLine, RiCloseLine } from "@remixicon/react";
import type { DeepKeys, DeepValue, Updater } from "@tanstack/react-form";
import { format, startOfMonth } from "date-fns";
import { useCallback, useEffect, useEffectEvent, useRef, useState } from "react";
import type { ReactNode, KeyboardEvent } from "react";
import { useTranslation } from "react-i18next";

import { Button } from "#/components/ui/button.tsx";
import { Calendar } from "#/components/ui/calendar.tsx";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "#/components/ui/input-group.tsx";
import { Popover, PopoverContent, PopoverTrigger } from "#/components/ui/popover.tsx";

import { useTemporalPicker } from "../../hooks/use-temporal-picker.ts";
import type { useTenonDateConfig } from "../../hooks/use-tenon-date-config.ts";
import { useTenonFormDraft } from "../../hooks/use-tenon-form-draft.ts";
import { useTenonFormInteraction, useTenonFormScope } from "../../hooks/use-tenon-form-scope.ts";
import type {
  DateFieldName,
  DateInputSlot,
  TenonFormDateProps,
} from "../../types/tenon-form-date.types.ts";
import type { TimePrecision, TimeUnit } from "../../types/tenon-form-time.types.ts";
import {
  completeDateSeparator,
  formatCalendarDate,
  parseCanonicalDate,
  parseDateText,
} from "../../utils/date-format.util.ts";
import { createDateTimeEdit, getDateTimeKey } from "../../utils/date-time-value.util.ts";
import type { DateTimeBounds } from "../../utils/date-time-value.util.ts";
import {
  createDateEdit,
  getDateBoundsIssue,
  getDateKey,
  isDateFieldWrite,
  readDateRange,
} from "../../utils/date-value.util.ts";
import type { DateBounds, DateIssue } from "../../utils/date-value.util.ts";
import { parseTime } from "../../utils/time-value.util.ts";
import type { TenonControlAssociations } from "../tenon-form-field/tenon-form-field.tsx";
import { TenonFormValueSymbol } from "../tenon-form-value-symbol/tenon-form-value-symbol.tsx";
import { TimePanel } from "../time-panel/time-panel.tsx";

type Endpoint = "from" | "to";
type DateName<Model> =
  | DateFieldName<Model, boolean, "date">
  | DateFieldName<Model, boolean, "string">;
type DateBinding<Model, Name extends DeepKeys<Model>> = {
  name: Name;
  form: { store: { get: () => { isSubmitting: boolean } } };
  state: { value: DeepValue<Model, Name>; meta: { isTouched: boolean } };
  store: {
    get: () => { value: DeepValue<Model, Name>; meta: { isTouched: boolean } };
    subscribe: (
      listener: (state: { value: DeepValue<Model, Name>; meta: { isTouched: boolean } }) => void,
    ) => { unsubscribe: () => void };
  };
  handleChange: (value: Updater<DeepValue<Model, Name>>) => void;
  handleBlur: () => void;
  validate: (cause: "change" | "blur") => unknown;
  setMeta: (updater: <Meta extends { isTouched: boolean }>(previous: Meta) => Meta) => void;
  getMeta: () => { errorMap: { onSubmit?: unknown; onBlur?: unknown } };
  setErrorMap: (map: { onSubmit: string | undefined }) => void;
};
type DateControlProps<Model, Name extends DeepKeys<Model>> = {
  field: DateBinding<Model, Name>;
  controlProps: TenonControlAssociations;
  config: ReturnType<typeof useTenonDateConfig>;
  bounds: DateBounds;
  validationBounds: DateBounds | DateTimeBounds;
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
  validationBounds,
  getMessage,
  isRange,
  valueType,
  allowClear,
  placeholder,
  autoFocus,
  slotProps,
  showTime = false,
  precision = "minute",
  openOnFocus,
  open,
  defaultOpen,
  onOpenChange,
}: DateControlProps<Model, Name>) {
  const { store, getMeta, setErrorMap, validate } = field;
  const draftIssue = useRef<DateIssue | undefined>(undefined);
  const draftMessage = useRef<string | undefined>(undefined);
  const { t } = useTranslation(["common"]);
  const { registerReset } = useTenonFormScope(field.form.store);
  const interaction = useTenonFormInteraction();
  const [text, setText] = useState<Partial<Record<Endpoint, string>>>({});
  const textRef = useRef(text);
  const endpointIssues = useRef<Partial<Record<Endpoint, DateIssue>>>({});
  const pendingBase = useRef<{ value: unknown } | undefined>(undefined);
  const isEditing = useRef(false);
  const isSelectingEnd = useRef(false);
  // Native validation can clear submit errors; surface the current draft only when feedback is requested.
  const reportDraft = useCallback(() => {
    const message = draftMessage.current;
    if (message) {
      setErrorMap({ onSubmit: message });
    }
  }, [setErrorMap]);
  const notifyDraft = useTenonFormDraft(field, {
    getError: () => draftMessage.current,
    hasDraft: () => draftMessage.current !== undefined,
    reportDraft,
  });
  // One local editing session belongs to the native value it started from.
  function discardPending() {
    const message = draftMessage.current;
    pendingBase.current = undefined;
    draftIssue.current = undefined;
    draftMessage.current = undefined;
    endpointIssues.current = {};
    textRef.current = {};
    isEditing.current = false;
    isSelectingEnd.current = false;
    setText({});
    if (message && getMeta().errorMap.onSubmit === message) {
      setErrorMap({ onSubmit: undefined });
    }
    if (message !== undefined) {
      notifyDraft();
    }
  }
  const {
    isOpen,
    focusPopup: shouldFocusCalendar,
    root: controlRoot,
    attachPopup: attachPickerPopup,
    request,
    openInput,
    onInputFocus,
    onInputClick,
    onInputPointerDown,
    onInputKeyDown,
    onPopoverOpenChange,
    onCompoundBlur,
    prepareTrigger,
  } = useTemporalPicker({
    openOnFocus,
    open,
    defaultOpen,
    onOpenChange,
    disabled: controlProps.disabled,
    onBlur: () => {
      field.handleBlur();
      reportDraft();
    },
    session: showTime
      ? {
          hasPending: () => pendingBase.current !== undefined,
          cancel: discardPending,
          keep: reportDraft,
          confirm,
        }
      : undefined,
  });
  const [activeEndpoint, setActiveEndpoint] = useState<Endpoint>("from");
  const lastWrite = useRef<{ value: unknown } | undefined>(undefined);
  const lastModel = useRef<unknown>(field.state.value);
  const fromInput = useRef<HTMLInputElement | null>(null);
  const toInput = useRef<HTMLInputElement | null>(null);
  const [popup, setPopup] = useState<HTMLDivElement | null>(null);
  const attachPopup = useCallback(
    (element: HTMLDivElement | null) => {
      attachPickerPopup(element);
      setPopup(element);
    },
    [attachPickerPopup],
  );
  const [numberOfMonths, setNumberOfMonths] = useState(1);
  const todayZone = config.issue ? "UTC" : config.timeZone;
  // Zone-free strings take today from the browser's local calendar; Dates use their effective zone.
  const today = parseCanonicalDate(
    valueType === "string"
      ? format(new Date(), "yyyy-MM-dd")
      : getDateKey(new Date(), "date", todayZone),
  );
  const firstValue = isRange ? readDateRange(field.state.value)?.from : field.state.value;
  const firstKey = config.issue ? undefined : getEndpointKey(firstValue);
  const [month, setMonth] = useState(() => parseCanonicalDate(firstKey) ?? today);
  const fromSlot = isRange ? slotProps?.fromInput : slotProps?.control;
  const fromBeforeInput = fromSlot?.onBeforeInput ?? fromSlot?.onBeforeInputCapture;
  const toBeforeInput =
    slotProps?.toInput?.onBeforeInput ?? slotProps?.toInput?.onBeforeInputCapture;

  // Reset and hydration retire only local state; own echoes and unrelated notifications retain drafts.
  const retire = useEffectEvent(() => {
    discardPending();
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
      if ((changed && !ownEcho) || (isEditing.current && !state.meta.isTouched)) {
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
      draftIssue.current = undefined;
    },
    [store, draftIssue, getMeta, setErrorMap],
  );

  // Full effective bounds revalidate native state; Calendar day limits alone miss clock changes.
  useEffect(() => {
    const blurError = getMeta().errorMap.onBlur;
    const hasBoundsBlurError =
      showTime &&
      blurError !== undefined &&
      (blurError === getMessage("bounds") ||
        blurError === getMessage("interval") ||
        blurError === getMessage("configuration"));
    void validate("change");
    // A native submit also runs blur validation; refresh that owned result without erasing business errors.
    if (hasBoundsBlurError) {
      void validate("blur");
    }
    reportDraft();
  }, [
    validate,
    getMeta,
    getMessage,
    reportDraft,
    showTime,
    validationBounds.minimum,
    validationBounds.maximum,
    validationBounds.issue,
  ]);

  // Render one logical month when two grids cannot fit the popup's actual available width.
  useEffect(() => {
    if (!popup || !isRange || showTime) {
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
  }, [popup, isRange, showTime]);

  // Derive a candidate from endpoint text; untouched values retain their exact object/instant.
  function getCandidate(current: unknown, edits: Partial<Record<Endpoint, string>>) {
    if (config.issue || !config.compiled) {
      return { value: current, changed: false, issue: "configuration" as const };
    }
    const previous = readDateRange(current);
    function endpointValue(endpoint: Endpoint) {
      const value = isRange ? previous?.[endpoint] : current;
      const raw = edits[endpoint];
      if (raw === undefined || (raw === "" && (value === null || value === undefined))) {
        return {
          value,
          issue:
            value !== null &&
            value !== undefined &&
            !getDateTimeKey(value, valueType, config.timeZone, precision)
              ? ("invalid" as const)
              : undefined,
        };
      }
      if (raw === "" && allowClear) {
        return { value: null, issue: undefined };
      }
      // One emptied range endpoint is an unfinished pair, not unreadable text.
      if (raw === "" && isRange) {
        return { value, issue: "incomplete" as const };
      }
      const pieces = splitText(raw);
      const day = config.compiled && parseDateText(pieces.date, config.compiled);
      const clock = parseTime(pieces.clock, precision);
      if (!day || !clock) {
        return {
          value,
          issue:
            precision === "minute" && parseTime(pieces.clock, "second")
              ? ("precision" as const)
              : ("invalid" as const),
        };
      }
      const key = `${day}T${clock}`;
      if (getDateTimeKey(value, valueType, config.timeZone, precision) === key) {
        return { value, issue: undefined };
      }
      const converted = convert(key);
      return {
        value: converted,
        issue: converted === undefined ? ("unsupported" as const) : undefined,
      };
    }
    const from = endpointValue("from");
    const to = isRange ? endpointValue("to") : undefined;
    const changed = isRange
      ? !Object.is(previous?.from, from.value) || !Object.is(previous?.to, to?.value)
      : !Object.is(current, from.value);
    const incomplete =
      isRange &&
      changed &&
      (from.value === null ||
        from.value === undefined ||
        to?.value === null ||
        to?.value === undefined);
    let value = from.value;
    if (isRange) {
      value = changed ? { from: from.value, to: to?.value } : current;
    }
    return {
      value,
      changed,
      issue: from.issue ?? to?.issue ?? (incomplete ? ("incomplete" as const) : undefined),
    };
  }
  function stageText(raw: string, endpoint: Endpoint) {
    const previousText = textRef.current[endpoint];
    const current = store.get().value;
    if (pendingBase.current && !Object.is(pendingBase.current.value, current)) {
      discardPending();
    }
    markEditing();
    textRef.current = { ...textRef.current, [endpoint]: raw };
    setText(textRef.current);
    const candidate = getCandidate(current, textRef.current);
    const message = draftMessage.current;
    pendingBase.current = candidate.changed || candidate.issue ? { value: current } : undefined;
    draftIssue.current = candidate.issue;
    draftMessage.current = candidate.issue ? getMessage(candidate.issue) : undefined;
    if (!candidate.issue && candidate.changed) {
      draftMessage.current = t("form.dateTime.pending");
    }
    // Open editing stays quiet unless a native submission is already waiting on validation.
    const surfaced =
      isOpen && !field.form.store.get().isSubmitting ? undefined : draftMessage.current;
    if (surfaced || (message && getMeta().errorMap.onSubmit === message)) {
      setErrorMap({ onSubmit: surfaced });
    }
    if (previousText !== raw || message !== draftMessage.current) {
      notifyDraft();
    }
  }
  function confirm() {
    if (controlProps.disabled || !interaction.canInteract()) {
      return;
    }
    const current = store.get().value;
    if (pendingBase.current && !Object.is(pendingBase.current.value, current)) {
      discardPending();
      request(false);
      return;
    }
    const candidate = getCandidate(current, textRef.current);
    if (candidate.issue) {
      // Enter can reach an unconfirmable session; show why instead of ignoring it.
      reportDraft();
      return;
    }
    // Wrapper validators run during handleChange and must see the accepted session as resolved.
    discardPending();
    if (candidate.changed) {
      publish(candidate.value);
    }
    request(false, true);
  }

  // Every edit marks touched, letting an equal-value native reset retire even popup-only state.
  function markEditing() {
    isEditing.current = true;
    if (!store.get().meta.isTouched) {
      field.setMeta((previous) => ({ ...previous, isTouched: true }));
    }
  }
  // Report new editing failures immediately so a pending native submit cannot use stale data.
  function reportIssue(issue: DateIssue | undefined) {
    const previous = draftMessage.current;
    draftIssue.current = issue;
    draftMessage.current = issue ? getMessage(issue) : undefined;
    setErrorMap({ onSubmit: draftMessage.current });
    if (previous !== undefined || draftMessage.current !== undefined) {
      notifyDraft();
    }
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
      lastWrite.current = { value };
      field.handleChange(value);
    }
  }
  // Range endpoints are read from the one native object rather than a separate draft model.
  function getEndpointValue(endpoint: Endpoint) {
    const current = store.get().value;
    return isRange ? readDateRange(current)?.[endpoint] : current;
  }
  // The calendar uses a private UTC day representation; values keep their mode-specific semantics.
  function getEndpointKey(value: unknown) {
    const key = getDisplayKey(value);
    return showTime ? key?.slice(0, 10) : key;
  }
  function getDisplayKey(value: unknown) {
    return showTime
      ? getDateTimeKey(value, valueType, config.timeZone, precision)
      : getDateKey(value, valueType, config.timeZone);
  }
  function formatEndpoint(value: unknown) {
    if (value === null || value === undefined) {
      return "";
    }
    const key = config.issue ? undefined : getDisplayKey(value);
    if (key && config.compiled) {
      return (
        formatCalendarDate(key.slice(0, 10), config.compiled) +
        (showTime ? ` ${key.slice(11)}` : "")
      );
    }
    return typeof value === "string" || value instanceof Date ? String(value) : "";
  }
  // Render snapshots drive display; operation-time text falls back to the live native value.
  function getDisplay(endpoint: Endpoint) {
    const range = readDateRange(field.state.value);
    return text[endpoint] ?? formatEndpoint(isRange ? range?.[endpoint] : field.state.value);
  }
  function getCurrentText(endpoint: Endpoint) {
    return textRef.current[endpoint] ?? formatEndpoint(getEndpointValue(endpoint));
  }
  function splitText(raw: string) {
    if (config.compiled && parseDateText(raw, config.compiled)) {
      return { date: raw, clock: "" };
    }
    const match = raw.match(/^(.*)[ T]([0-9:]*)$/u);
    return match ? { date: match[1] ?? "", clock: match[2] ?? "" } : { date: raw, clock: "" };
  }
  // Only edits cross from calendar fields into an effective-zone instant.
  function convert(key: string) {
    if (valueType === "string") {
      return key;
    }
    return showTime
      ? createDateTimeEdit(key, config.timeZone, precision)
      : createDateEdit(key, config.timeZone);
  }
  function publishEndpoint(value: unknown, endpoint: Endpoint) {
    const previous = readDateRange(store.get().value);
    publish(
      isRange
        ? {
            from: endpoint === "from" ? value : (previous?.from ?? null),
            to: endpoint === "to" ? value : (previous?.to ?? null),
          }
        : value,
    );
  }
  // Date-times stage all edits; date-only controls retain immediate publication.
  function changeText(raw: string, endpoint: Endpoint) {
    if (controlProps.disabled || !interaction.canInteract()) {
      return;
    }
    if (showTime) {
      stageText(raw, endpoint);
      return;
    }
    markEditing();
    textRef.current = { ...textRef.current, [endpoint]: raw };
    setText(textRef.current);
    if (!config.compiled || config.issue) {
      reportEndpointIssue(endpoint, "configuration");
      return;
    }
    const current = getEndpointValue(endpoint);
    if (raw === "" && (current === null || current === undefined)) {
      reportEndpointIssue(endpoint, undefined);
      return;
    }
    if (raw === "" && allowClear) {
      publishEndpoint(null, endpoint);
      reportEndpointIssue(endpoint, undefined);
      return;
    }
    const key = parseDateText(raw, config.compiled);
    if (!key) {
      reportEndpointIssue(endpoint, "invalid");
      return;
    }
    const issue = getDateBoundsIssue(key, bounds);
    if (issue) {
      reportEndpointIssue(endpoint, issue);
      return;
    }
    const value = convert(key);
    if (value === undefined) {
      reportEndpointIssue(endpoint, "unsupported");
      return;
    }
    reportEndpointIssue(endpoint, undefined);
    publishEndpoint(value, endpoint);
  }
  // Unit intent composes with current endpoint/date fields after any capture-phase native write.
  function changeTimePart(part: TimeUnit, unit: string) {
    if (controlProps.disabled || !interaction.canInteract()) {
      return;
    }
    const pieces = splitText(getCurrentText(activeEndpoint));
    const parts = pieces.clock.split(":");
    const column = ["hour", "minute", "second"].indexOf(part);
    const next = Array.from({ length: precision === "second" ? 3 : 2 }, (_, index) =>
      index === column ? unit : (parts[index] ?? ""),
    );
    changeText(`${pieces.date} ${next.join(":")}`, activeEndpoint);
  }
  // Tail typing in a fixed numeric format writes the completed text through the controlled value,
  // as an ordinary edit does. Browser Undo does not step back over that write.
  const completeSeparator = useEffectEvent(
    (event: InputEvent, element: HTMLInputElement, endpoint: Endpoint) => {
      const previous = element.value;
      if (
        !config.compiled ||
        showTime ||
        !interaction.canInteract() ||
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
    if (!showTime && !draftIssue.current) {
      const next = { ...textRef.current };
      delete next[endpoint];
      textRef.current = next;
      setText(next);
    }
  }
  // A fresh opening restarts date-only range selection; active endpoints own date-time edits.
  function prepareCalendar(endpoint: Endpoint) {
    if (controlProps.disabled || !interaction.canInteract()) {
      return;
    }
    setActiveEndpoint(endpoint);
    markEditing();
    if (!isOpen) {
      isSelectingEnd.current = false;
      const pendingDay =
        showTime && config.compiled
          ? parseDateText(splitText(getCurrentText(endpoint)).date, config.compiled)
          : undefined;
      const key = config.issue
        ? undefined
        : (pendingDay ?? getEndpointKey(getEndpointValue(endpoint)));
      setMonth(parseCanonicalDate(key) ?? today);
    }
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
    if (showTime) {
      if (config.compiled) {
        const pieces = splitText(getCurrentText(activeEndpoint));
        changeText(`${formatCalendarDate(key, config.compiled)} ${pieces.clock}`, activeEndpoint);
      }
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
      request(false, true);
      return;
    }
    const previous = readDateRange(store.get().value);
    const anchorKey = getDateKey(previous?.from, valueType, config.timeZone);
    if (!isSelectingEnd.current || !anchorKey) {
      publish({ from: value, to: null });
      isSelectingEnd.current = true;
    } else {
      publish(
        key < anchorKey ? { from: value, to: previous?.from } : { from: previous?.from, to: value },
      );
      isSelectingEnd.current = false;
      request(false, true);
    }
  }
  const clockHint = precision === "second" ? " HH:mm:ss" : " HH:mm";
  const formatHint = config.compiled?.hint;
  const defaultHint =
    formatHint === undefined ? undefined : formatHint + (showTime ? clockHint : "");
  // Endpoints share field feedback and keep distinct, fully labelled native input names.
  function renderInput(endpoint: Endpoint, slot: DateInputSlot | undefined) {
    const { ref, onClick, onPointerDown, ...attributes } = slot ?? {};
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
        onFocus={(event) => {
          prepareCalendar(endpoint);
          onInputFocus(event.currentTarget);
        }}
        required={controlProps.required}
        value={getDisplay(endpoint)}
        placeholder={placeholder ?? slot?.placeholder ?? defaultHint}
        autoFocus={endpoint === "from" ? (autoFocus ?? slot?.autoFocus) : slot?.autoFocus}
        autoComplete={slot?.autoComplete ?? "off"}
        onPointerDown={(event) => {
          onPointerDown?.(event);
          if (!event.defaultPrevented) {
            onInputPointerDown();
          }
        }}
        onClick={(event) => {
          onClick?.(event);
          if (!event.defaultPrevented) {
            prepareCalendar(endpoint);
            onInputClick(event.currentTarget);
          }
        }}
        onChange={(event) => changeText(event.currentTarget.value, endpoint)}
        onBlur={() => blur(endpoint)}
        onKeyDown={(event) => {
          if (event.altKey && event.key === "ArrowDown") {
            prepareCalendar(endpoint);
          }
          onInputKeyDown(event);
        }}
      />
    );
  }
  const range = readDateRange(field.state.value);
  function selectedDay(endpoint: Endpoint) {
    const raw = text[endpoint];
    return showTime && raw !== undefined && config.compiled
      ? parseDateText(splitText(raw).date, config.compiled)
      : getEndpointKey(isRange ? range?.[endpoint] : field.state.value);
  }
  const from = config.issue ? undefined : parseCanonicalDate(selectedDay("from"));
  const to = config.issue ? undefined : parseCanonicalDate(selectedDay("to"));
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
    numberOfMonths: isRange && !showTime ? numberOfMonths : 1,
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
    <Popover open={isOpen} onOpenChange={onPopoverOpenChange}>
      <InputGroup
        ref={controlRoot}
        className="tenon-date-input"
        data-date-range={isRange && !showTime ? "" : undefined}
        onBlur={onCompoundBlur}
        role={isRange ? "group" : undefined}
        aria-labelledby={controlProps["aria-labelledby"]}
        aria-invalid={controlProps["aria-invalid"]}
      >
        {isRange && (
          <>
            <span id={`${controlProps.id}-from-label`} className="sr-only">
              {t(showTime ? "form.dateTime.from" : "form.date.from")}
            </span>
            <span id={`${controlProps.id}-to-label`} className="sr-only">
              {t(showTime ? "form.dateTime.to" : "form.date.to")}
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
                  if (controlProps.disabled || !interaction.canInteract()) {
                    return;
                  }
                  markEditing();
                  discardPending();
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
            onClick={() => {
              prepareCalendar(activeEndpoint);
              prepareTrigger();
              if (!isOpen && fromInput.current) {
                openInput(
                  activeEndpoint === "to"
                    ? (toInput.current ?? fromInput.current)
                    : fromInput.current,
                  true,
                );
              }
            }}
          >
            <RiCalendarLine aria-hidden="true" className="size-4" />
          </PopoverTrigger>
        </InputGroupAddon>
      </InputGroup>
      <PopoverContent
        ref={attachPopup}
        className="tenon-date-popup max-h-(--available-height) w-auto max-w-[calc(100vw-2rem)] overflow-y-auto p-2"
        anchor={controlRoot}
        align="start"
        initialFocus={shouldFocusCalendar}
        finalFocus={false}
        onBlur={onCompoundBlur}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.stopPropagation();
          }
        }}
      >
        {showTime && isRange && (
          <div className="flex gap-2" role="group" aria-label={t("form.dateTime.chooseEndpoint")}>
            {(["from", "to"] as const).map((endpoint) => (
              <Button
                key={endpoint}
                type="button"
                variant={activeEndpoint === endpoint ? "default" : "ghost"}
                aria-pressed={activeEndpoint === endpoint}
                onClick={() => {
                  if (!interaction.canInteract()) {
                    return;
                  }
                  setActiveEndpoint(endpoint);
                  const input = endpoint === "from" ? fromInput.current : toInput.current;
                  if (input) {
                    openInput(input);
                  }
                }}
              >
                {t(`form.dateTime.${endpoint}`)}
              </Button>
            ))}
          </div>
        )}
        <div className={showTime ? "flex flex-wrap items-start gap-3" : undefined}>
          {isRange && !showTime ? (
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
              selected={showTime && activeEndpoint === "to" ? to : from}
              onSelect={(day) => {
                if (day) {
                  selectDay(day);
                }
              }}
            />
          )}
          {showTime && (
            <TimePanel
              value={splitText(getDisplay(activeEndpoint)).clock}
              precision={precision}
              disabled={controlProps.disabled}
              onChange={changeTimePart}
            />
          )}
        </div>
        {showTime && (
          <div className="sticky bottom-0 mt-2 flex justify-end border-t bg-popover pt-2">
            <Button
              type="button"
              disabled={
                controlProps.disabled || getCandidate(field.state.value, text).issue !== undefined
              }
              onClick={confirm}
            >
              {t("form.dateTime.confirm")}
            </Button>
          </div>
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
  showTime = false,
  precision: TimePrecision = "minute",
): ReactNode {
  if (value === null || value === undefined) {
    return <TenonFormValueSymbol type="empty" />;
  }
  const display = (entry: unknown) => {
    if (entry === null || entry === undefined) {
      return <TenonFormValueSymbol type="empty" />;
    }
    let key: string | undefined;
    if (!config.issue) {
      key = showTime
        ? getDateTimeKey(entry, valueType, config.timeZone, precision)
        : getDateKey(entry, valueType, config.timeZone);
    }
    if (key && config.compiled) {
      return (
        formatCalendarDate(key.slice(0, 10), config.compiled) +
        (showTime ? ` ${key.slice(11)}` : "")
      );
    }
    return showTime && typeof entry === "string" ? entry : invalidMessage;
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
