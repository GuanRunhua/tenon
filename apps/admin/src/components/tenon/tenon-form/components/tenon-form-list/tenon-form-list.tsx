import type {
  DeepKeys,
  DeepValue,
  FieldAsyncValidateOrFn,
  FieldValidateOrFn,
  FormAsyncValidateOrFn,
  FormValidateOrFn,
  ReactFormExtendedApi,
  UseFieldOptionsBound,
} from "@tanstack/react-form";
import { useSelector } from "@tanstack/react-form";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { ReactNode, RefObject } from "react";

import type { FormFieldError } from "#/lib/utils/form-error.util.ts";

import { useTenonFormConfig } from "../../hooks/use-tenon-form-config.ts";
import { useTenonFormInteraction, useTenonFormScope } from "../../hooks/use-tenon-form-scope.ts";
import type { ListFieldName, ListRowKey } from "../../types/tenon-form-list.types.ts";
import { hasContent } from "../../utils/react-node.util.ts";
import { TenonFormField } from "../tenon-form-field/tenon-form-field.tsx";
import type { TenonFormItemPresentationProps } from "../tenon-form-field/tenon-form-field.tsx";
import {
  createListKey,
  createListKeyState,
  planListKeys,
  reconcileListKeys,
  takeUnreportedProblems,
} from "./utils/list-keys.util.ts";
import type { ListKeyState } from "./utils/list-keys.util.ts";
import {
  moveListIndex,
  planListRevalidation,
  removeListIndex,
} from "./utils/list-revalidation.util.ts";
import type { ListRevalidation } from "./utils/list-revalidation.util.ts";

const NO_SERVER_ERRORS: readonly FormFieldError[] = [];
// Q32: one structural List per form and path. Native fieldInfo holds a single instance per name,
// so it cannot detect a second owner itself.
const owners = new WeakMap<object, Map<string, object>>();

// One binding lifetime: a changed name starts fresh keys and invalidates every older helper.
type ListSession = { name: string; keys: ListKeyState; pending: ListRevalidation[] };

// Bind the structural List to the native form; rows are composed by the page from bound members.
export function createTenonFormList<
  Model,
  FormOnMount extends undefined | FormValidateOrFn<Model>,
  FormOnChange extends undefined | FormValidateOrFn<Model>,
  FormOnChangeAsync extends undefined | FormAsyncValidateOrFn<Model>,
  FormOnBlur extends undefined | FormValidateOrFn<Model>,
  FormOnBlurAsync extends undefined | FormAsyncValidateOrFn<Model>,
  FormOnSubmit extends undefined | FormValidateOrFn<Model>,
  FormOnSubmitAsync extends undefined | FormAsyncValidateOrFn<Model>,
  FormOnDynamic extends undefined | FormValidateOrFn<Model>,
  FormOnDynamicAsync extends undefined | FormAsyncValidateOrFn<Model>,
  FormOnServer extends undefined | FormAsyncValidateOrFn<Model>,
  SubmitMeta,
>(
  form: ReactFormExtendedApi<
    Model,
    FormOnMount,
    FormOnChange,
    FormOnChangeAsync,
    FormOnBlur,
    FormOnBlurAsync,
    FormOnSubmit,
    FormOnSubmitAsync,
    FormOnDynamic,
    FormOnDynamicAsync,
    FormOnServer,
    SubmitMeta
  >,
) {
  // The native array helpers own the accepted names and row value, so List reuses their types.
  type ArrayName = Parameters<typeof form.pushFieldValue>[0];
  type ListName = ListFieldName<Model> & DeepKeys<Model> & ArrayName;
  type Row<Name extends ArrayName> = Parameters<typeof form.pushFieldValue<Name>>[1];
  type TenonFormListRow<Name extends ListName> = {
    key: string;
    index: number;
    getFieldName: <const Relative extends string>(
      relative: Relative & DeepKeys<Row<Name>>,
    ) => `${Name}[${number}].${Relative}`;
    remove: () => void;
    moveTo: (destination: number) => void;
  };
  type TenonFormListBinding<Name extends ListName> = {
    rows: readonly TenonFormListRow<Name>[];
    add: (row: Row<Name>) => { key: string; index: number; value: Row<Name> } | undefined;
    readOnly: boolean;
    disabled: boolean;
  };
  type ListLive<Name extends ListName> = {
    session: ListSession;
    isEditable: () => boolean;
    rowKey: ListRowKey<Row<Name>> | undefined;
  };
  type ListRowsProps<Name extends ListName> = {
    name: Name;
    value: unknown;
    session: ListSession;
    live: RefObject<ListLive<Name>>;
    rowKey: ListRowKey<Row<Name>> | undefined;
    readOnly: boolean;
    disabled: boolean;
    children: (binding: TenonFormListBinding<Name>) => ReactNode;
  };

  // The model types guarantee an array; the check rejects an absent container that slipped past
  // them, which the caller normalizes before entering the form.
  function isRowList<Name extends ListName>(value: unknown): value is readonly Row<Name>[] {
    return Array.isArray(value);
  }
  function readRows<Name extends ListName>(name: Name, value: unknown) {
    if (!isRowList<Name>(value)) {
      throw new Error(`TenonFormList: "${name}" must hold an array`);
    }
    return value;
  }
  // Q16: the default id, a direct member name or a resolver of the inferred row.
  function readRowKey<Name extends ListName>(
    row: Row<Name>,
    rowKey: ListRowKey<Row<Name>> | undefined,
  ): unknown {
    if (typeof rowKey === "function") {
      return rowKey(row);
    }
    return typeof row === "object" && row !== null ? Reflect.get(row, rowKey ?? "id") : undefined;
  }
  // A registered name is a native field name; only those can be read or revalidated.
  function isRegisteredName(name: string): name is DeepKeys<Model> {
    return Object.hasOwn(form.fieldInfo, name);
  }

  // Reconciles keys while rendering and owns the actions, which resolve their row by live key.
  function ListRows<Name extends ListName>({
    name,
    value,
    session,
    live,
    rowKey,
    readOnly,
    disabled,
    children,
  }: ListRowsProps<Name>) {
    const entries = reconcileListKeys(
      session.keys,
      readRows(name, value),
      (row) => readRowKey(row, rowKey),
      name,
    );
    // Q39: an invalid or repeated identity is a data error: report it once, keep rendering.
    useEffect(() => {
      for (const problem of takeUnreportedProblems(session.keys)) {
        reportError(new Error(problem));
      }
    });
    // Q37: passive effects run after the commit's layout effects, where the rows' indexed fields
    // mount at their new names, so the rerun reaches the new FieldApi instances.
    useEffect(() => {
      for (const { name: fieldName, causes } of session.pending.splice(0)) {
        if (isRegisteredName(fieldName) && form.getFieldInfo(fieldName).instance) {
          for (const cause of causes) {
            // A throwing async validator goes to the error report, like a failed removal.
            Promise.resolve(form.validateField(fieldName, cause)).catch((error: unknown) =>
              reportError(error),
            );
          }
        }
      }
    });

    function isCurrent() {
      return live.current.session === session && live.current.isEditable();
    }
    function currentEntries() {
      return reconcileListKeys(
        session.keys,
        readRows(name, form.getFieldValue(name)),
        (row) => readRowKey(row, live.current.rowKey),
        name,
      );
    }
    function planRevalidation(rowCount: number, nextIndex: (index: number) => number | undefined) {
      const fieldNames = Object.keys(form.fieldInfo);
      const plan = planListRevalidation(
        name,
        fieldNames,
        (fieldName) => (isRegisteredName(fieldName) ? form.getFieldMeta(fieldName) : undefined),
        (index) => (index < rowCount ? nextIndex(index) : undefined),
      );
      session.pending.push(...plan);
    }
    function add(row: Row<Name>) {
      if (!isCurrent()) {
        return undefined;
      }
      const before = currentEntries();
      const key = createListKey();
      planListKeys(session.keys, [...before, { key, id: undefined }]);
      form.pushFieldValue(name, row);
      return { key, index: before.length, value: row };
    }
    function remove(key: string) {
      if (!isCurrent()) {
        return;
      }
      const before = currentEntries();
      const index = before.findIndex((entry) => entry.key === key);
      if (index === -1) {
        return;
      }
      planRevalidation(before.length, removeListIndex(index));
      planListKeys(
        session.keys,
        before.filter((_, position) => position !== index),
      );
      // Q38: nothing waits on removal; a native rejection goes to the owning error report.
      form.removeFieldValue(name, index).catch((error: unknown) => reportError(error));
    }
    function moveTo(key: string, destination: number) {
      if (!isCurrent()) {
        return;
      }
      const before = currentEntries();
      const index = before.findIndex((entry) => entry.key === key);
      const moved = before[index];
      if (!moved) {
        return;
      }
      if (!Number.isInteger(destination) || destination < 0 || destination >= before.length) {
        throw new RangeError(
          `TenonFormList: destination ${destination} is outside 0–${before.length - 1}`,
        );
      }
      if (destination === index) {
        return;
      }
      const next = before.filter((_, position) => position !== index);
      next.splice(destination, 0, moved);
      planRevalidation(before.length, moveListIndex(index, destination));
      planListKeys(session.keys, next);
      form.moveFieldValues(name, index, destination);
    }
    const rows = entries.map((entry, index): TenonFormListRow<Name> => ({
      key: entry.key,
      index,
      getFieldName: (relative) => `${name}[${index}].${relative}`,
      remove: () => remove(entry.key),
      moveTo: (destination) => moveTo(entry.key, destination),
    }));
    return children({ rows, add, readOnly, disabled });
  }

  // Field options as the other members take them; List owns the native mode and binding.
  type TenonFormListProps<
    Name extends ListName,
    OnMount extends undefined | FieldValidateOrFn<Model, Name, DeepValue<Model, Name>>,
    OnChange extends undefined | FieldValidateOrFn<Model, Name, DeepValue<Model, Name>>,
    OnChangeAsync extends undefined | FieldAsyncValidateOrFn<Model, Name, DeepValue<Model, Name>>,
    OnBlur extends undefined | FieldValidateOrFn<Model, Name, DeepValue<Model, Name>>,
    OnBlurAsync extends undefined | FieldAsyncValidateOrFn<Model, Name, DeepValue<Model, Name>>,
    OnSubmit extends undefined | FieldValidateOrFn<Model, Name, DeepValue<Model, Name>>,
    OnSubmitAsync extends undefined | FieldAsyncValidateOrFn<Model, Name, DeepValue<Model, Name>>,
    OnDynamic extends undefined | FieldValidateOrFn<Model, Name, DeepValue<Model, Name>>,
    OnDynamicAsync extends undefined | FieldAsyncValidateOrFn<Model, Name, DeepValue<Model, Name>>,
  > = Pick<
    UseFieldOptionsBound<
      Model,
      Name,
      DeepValue<Model, Name>,
      OnMount,
      OnChange,
      OnChangeAsync,
      OnBlur,
      OnBlurAsync,
      OnSubmit,
      OnSubmitAsync,
      OnDynamic,
      OnDynamicAsync
    >,
    "name" | "validators" | "listeners" | "asyncAlways" | "asyncDebounceMs"
  > &
    Omit<TenonFormItemPresentationProps<DeepValue<Model, Name>, Name>, "label"> & {
      label?: ReactNode;
      rowKey?: ListRowKey<Row<Name>>;
      children: (binding: TenonFormListBinding<Name>) => ReactNode;
      mode?: never;
      defaultValue?: never;
      defaultMeta?: never;
      disableErrorFlat?: never;
      form?: never;
      value?: never;
      errorMap?: never;
      error?: never;
      isTouched?: never;
      isValid?: never;
      store?: never;
      controlProps?: never;
    };

  // Subscribes to the array by value: array mode re-renders only when its internal array version
  // changes, which form.reset(values) does not bump. Presentation is the field family's, with the
  // label above and the description and array errors below the rows.
  return function TenonFormList<
    const Name extends ListName,
    OnMount extends undefined | FieldValidateOrFn<Model, Name, DeepValue<Model, Name>>,
    OnChange extends undefined | FieldValidateOrFn<Model, Name, DeepValue<Model, Name>>,
    OnChangeAsync extends undefined | FieldAsyncValidateOrFn<Model, Name, DeepValue<Model, Name>>,
    OnBlur extends undefined | FieldValidateOrFn<Model, Name, DeepValue<Model, Name>>,
    OnBlurAsync extends undefined | FieldAsyncValidateOrFn<Model, Name, DeepValue<Model, Name>>,
    OnSubmit extends undefined | FieldValidateOrFn<Model, Name, DeepValue<Model, Name>>,
    OnSubmitAsync extends undefined | FieldAsyncValidateOrFn<Model, Name, DeepValue<Model, Name>>,
    OnDynamic extends undefined | FieldValidateOrFn<Model, Name, DeepValue<Model, Name>>,
    OnDynamicAsync extends undefined | FieldAsyncValidateOrFn<Model, Name, DeepValue<Model, Name>>,
  >(
    props: TenonFormListProps<
      Name,
      OnMount,
      OnChange,
      OnChangeAsync,
      OnBlur,
      OnBlurAsync,
      OnSubmit,
      OnSubmitAsync,
      OnDynamic,
      OnDynamicAsync
    >,
  ) {
    const {
      name,
      rowKey,
      validators,
      listeners,
      asyncAlways,
      asyncDebounceMs,
      label,
      children,
      ...presentation
    } = props;
    const config = useTenonFormConfig();
    const interaction = useTenonFormInteraction();
    const { serverFeedback } = useTenonFormScope(form.store);
    const serverErrors = useSelector(
      serverFeedback,
      (state) => state.fields.get(name) ?? NO_SERVER_ERRORS,
    );
    const readOnly = presentation.readOnly ?? config.readOnly;
    const disabled =
      (presentation.disabled ?? config.disabled) ||
      (interaction.isLocked && interaction.disablesWhenLocked);
    const [stored, setStored] = useState(() => createSession(name));
    let session = stored;
    if (stored.name !== name) {
      session = createSession(name);
      setStored(session);
    }
    // Helpers act only while this List is mounted, editable and on the same binding lifetime.
    const live = useRef<ListLive<Name>>({ session, isEditable: () => false, rowKey });
    useLayoutEffect(() => {
      live.current = {
        session,
        // Q34: lifetime and the effective flags resolve before any operation-specific check.
        isEditable: () => !readOnly && !disabled && interaction.canInteract(),
        rowKey,
      };
    });
    useLayoutEffect(
      () => () => {
        live.current.isEditable = () => false;
      },
      [],
    );
    // A second owner is a configuration error. StrictMode's replayed mount deregisters first.
    useLayoutEffect(() => {
      const byName = owners.get(form) ?? new Map<string, object>();
      owners.set(form, byName);
      const owner = byName.get(name);
      if (owner && owner !== session) {
        throw new Error(`TenonFormList: "${name}" already has a List on this form`);
      }
      byName.set(name, session);
      return () => {
        if (byName.get(name) === session) {
          byName.delete(name);
        }
      };
    }, [name, session]);
    return (
      <form.Field<
        Name,
        DeepValue<Model, Name>,
        OnMount,
        OnChange,
        OnChangeAsync,
        OnBlur,
        OnBlurAsync,
        OnSubmit,
        OnSubmitAsync,
        OnDynamic,
        OnDynamicAsync
      >
        name={name}
        validators={validators}
        listeners={listeners}
        asyncAlways={asyncAlways}
        asyncDebounceMs={asyncDebounceMs}
      >
        {(field) => (
          <TenonFormField
            {...presentation}
            label={label}
            name={name}
            store={form.store}
            value={field.state.value}
            errorMap={field.state.meta.errorMap}
            serverErrors={serverErrors}
            isTouched={field.state.meta.isTouched}
            isValid={field.state.meta.isValid}
            composesRows
          >
            {(controlProps) => (
              // The group carries the label, description and array errors for its rows. ARIA
              // gives a group no invalid state, so an invalid List marks itself as the read-only
              // region does and takes the failed-submit focus.
              <div
                role="group"
                id={controlProps.id}
                aria-labelledby={hasContent(label) ? controlProps["aria-labelledby"] : undefined}
                aria-describedby={controlProps["aria-describedby"]}
                data-form-invalid={controlProps["aria-invalid"]}
                tabIndex={controlProps["aria-invalid"] ? -1 : undefined}
                className="min-w-0 outline-none"
              >
                <ListRows
                  name={name}
                  value={field.state.value}
                  session={session}
                  live={live}
                  rowKey={rowKey}
                  readOnly={readOnly}
                  disabled={disabled}
                >
                  {children}
                </ListRows>
              </div>
            )}
          </TenonFormField>
        )}
      </form.Field>
    );
  };
}

function createSession(name: string): ListSession {
  return { name, keys: createListKeyState(), pending: [] };
}
