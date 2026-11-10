import { useLayoutEffect, useMemo, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";

import {
  checkUploadLimits,
  createUploadQueue,
  getUploadValueIssue,
  readUploadRecords,
} from "../components/tenon-form-upload/utils/upload-queue.util.ts";
import type { UploadLimits } from "../components/tenon-form-upload/utils/upload-queue.util.ts";
import type {
  TenonFormUploadAdapter,
  TenonFormUploadAttachment,
} from "../types/tenon-form-upload.types.ts";
import { createFieldRetirement } from "../utils/field-retirement.util.ts";
import { useFieldValidity } from "./use-field-validity.ts";
import type { FieldValidityForm } from "./use-field-validity.ts";

type Meta = { isTouched: boolean; errorMap: { onSubmit?: unknown } };
type Binding = {
  name: string;
  read: () => unknown;
  write: (value: unknown) => void;
  getMeta: () => Meta | undefined;
  setMeta: (updater: <Current extends Meta>(previous: Current) => Current) => void;
  limits: UploadLimits;
  upload?: TenonFormUploadAdapter<TenonFormUploadAttachment>;
  isEditable: boolean;
  canRemove: boolean;
};

// Native store observation and temporary queue mutation stay outside React's render lifecycle.
function createUploadField(
  scope: Pick<Binding, "name"> & {
    store: FieldValidityForm<string>["store"];
    multiple: boolean;
  },
) {
  let binding: Binding | undefined;
  let publish: (() => void) | undefined;
  let isMounted = false;
  let wasEditable: boolean | undefined;
  const fieldRetirement = createFieldRetirement();
  let version = 0;
  let retirement = 0;
  const listeners = new Set<() => void>();
  // A native binding is installed before any picker, request or value action can run.
  function current() {
    if (!binding) {
      throw new Error("Upload requires a mounted binding");
    }
    return binding;
  }
  // Observe exact writes, including undefined, without using a legal value as an absence sentinel.
  function write(value: unknown) {
    fieldRetirement.markOwn(value);
    current().write(value);
  }
  // One native field owns each notification; no canonical attachment collection is duplicated.
  function notify() {
    version += 1;
    if (!isMounted) {
      return;
    }
    publish?.();
    for (const listener of listeners) {
      listener();
    }
  }
  const queue = createUploadQueue<TenonFormUploadAttachment>(
    {
      read: () => binding?.read(),
      write: (values) => write(scope.multiple ? values : values[0]),
      notify,
    },
    { multiple: scope.multiple, concurrency: 3 },
    () => Promise.reject(new Error("Missing upload adapter")),
  );
  // Retirement precedes abort and also invalidates transient view state.
  function retire() {
    retirement += 1;
    fieldRetirement.clearOwn();
    queue.retire();
  }
  // Native reset and external replacement retire work; own echoes and unrelated writes preserve it.
  function observe() {
    if (binding && fieldRetirement.observe(binding.read(), binding.getMeta()?.isTouched ?? false)) {
      retire();
    }
  }
  return {
    queue,
    getRetirement: () => retirement,
    getVersion: () => version,
    subscribe(this: void, listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    mount() {
      isMounted = true;
      const subscription = scope.store.subscribe(observe);
      return () => {
        isMounted = false;
        publish = undefined;
        subscription.unsubscribe();
        queue.retire();
      };
    },
    update(next: Binding, nextPublish: () => void) {
      binding = next;
      publish = nextPublish;
      observe();
      if (!next.isEditable && wasEditable !== false) {
        retire();
      }
      wasEditable = next.isEditable;
      queue.configure(
        next.limits,
        next.upload ?? (() => Promise.reject(new Error("Missing upload adapter"))),
      );
    },
    admit(this: void, files: readonly File[]) {
      const owner = current();
      if (!owner.isEditable) {
        return [];
      }
      owner.setMeta((previous) => ({ ...previous, isTouched: true }));
      return queue.admit(files);
    },
    remove(this: void, index: number) {
      const owner = current();
      if (!owner.isEditable || !owner.canRemove) {
        return;
      }
      const records = readUploadRecords(owner.read(), scope.multiple);
      write(scope.multiple ? records.filter((_, position) => position !== index) : null);
    },
    clear(this: void) {
      const owner = current();
      if (!owner.isEditable || !owner.canRemove) {
        return;
      }
      retire();
      if (readUploadRecords(owner.read(), scope.multiple).length) {
        write(scope.multiple ? [] : null);
      }
    },
  };
}

// React subscribes only to temporary changes; the registered Item retains canonical values/errors.
export function useUploadField<Name extends string>(
  binding: Binding & { form: FieldValidityForm<Name>; name: Name },
) {
  // The queue and retirement change outside React: a version re-renders the field and they are
  // read at render. React Compiler would cache those reads, so this hook stays uncompiled and
  // returns plain values.
  "use no memo";
  const { t } = useTranslation(["common"]);
  checkUploadLimits(binding.limits);
  if (binding.isEditable && !binding.upload) {
    throw new Error("Editable Upload requires an upload adapter");
  }
  const {
    form,
    name,
    limits: { multiple },
  } = binding;
  const { store } = form;
  const owner = useMemo(
    () => createUploadField({ store, name, multiple }),
    [store, name, multiple],
  );
  // The unfinished queue is part of Upload's check, so the field keeps it while hidden or read-only.
  const validity = useFieldValidity(form, name, {
    kind: "constraint",
    check: (value) => {
      const issue = getUploadValueIssue(value, multiple);
      if (issue) {
        return t(issue === "duplicate" ? "form.upload.duplicates" : "form.upload.invalid");
      }
      return owner.queue.getItems().length ? t("form.upload.unfinished") : undefined;
    },
    activation: "submit",
  });
  useSyncExternalStore(owner.subscribe, owner.getVersion, owner.getVersion);
  useLayoutEffect(() => owner.mount(), [owner]);
  useLayoutEffect(() => owner.update(binding, validity.publish));
  return {
    validity,
    queue: owner.queue,
    items: owner.queue.getItems(),
    rejections: owner.queue.getRejections(),
    retirement: owner.getRetirement(),
    admit: owner.admit,
    remove: owner.remove,
    clear: owner.clear,
  };
}
