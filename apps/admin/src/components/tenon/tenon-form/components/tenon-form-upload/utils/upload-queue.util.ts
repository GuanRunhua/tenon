import type { DeepValue } from "@tanstack/react-form";

import type {
  TenonFormUploadAttachment,
  TenonFormUploadAdapter,
  UploadFieldName,
} from "../../../types/tenon-form-upload.types.ts";

export type UploadLimits = {
  accept?: string;
  maxFileSize?: number | null;
  maxFileCount?: number | null;
  concurrency: number;
  multiple: boolean;
};
type State = "queued" | "uploading" | "failed";
type Item = {
  key: number;
  order: number;
  ticket: number;
  file: File;
  state: State;
  failure?: string;
  progress?: { loaded: number; total?: number };
  attempt?: Attempt;
};
type Attempt = { controller: AbortController; generation: number };
// Notices beside the field: refused at admission, or a returned attachment already in the list.
export type UploadRejection = { file: File; reason: "type" | "size" | "count" | "duplicate" };

// Backend attachment addresses are HTTP(S) or relative; executable/ephemeral schemes stay unusable.
export function isSafeFileUrl(value: unknown): value is string {
  if (typeof value !== "string" || value.trim() === "") {
    return false;
  }
  try {
    const parsed = new URL(value, "https://tenon.invalid");
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

// Runtime base validation deliberately preserves the caller's exact attachment object and extensions.
export function isAttachment(value: unknown): value is TenonFormUploadAttachment {
  if (
    !value ||
    typeof value !== "object" ||
    !("id" in value) ||
    !("originalName" in value) ||
    !("url" in value)
  ) {
    return false;
  }
  return (
    ((typeof value.id === "string" && value.id.trim() !== "") ||
      (typeof value.id === "number" && Number.isFinite(value.id))) &&
    typeof value.originalName === "string" &&
    value.originalName.trim() !== "" &&
    isSafeFileUrl(value.url) &&
    (!("name" in value) || value.name === undefined || typeof value.name === "string") &&
    (!("mimeType" in value) ||
      value.mimeType === undefined ||
      typeof value.mimeType === "string") &&
    (!("thumbnailUrl" in value) ||
      value.thumbnailUrl === undefined ||
      isSafeFileUrl(value.thumbnailUrl)) &&
    (!("size" in value) ||
      value.size === undefined ||
      (typeof value.size === "number" && Number.isSafeInteger(value.size) && value.size >= 0))
  );
}
export function checkUploadLimits(limits: UploadLimits) {
  for (const limit of [limits.maxFileSize, limits.maxFileCount]) {
    if (limit !== undefined && limit !== null && (!Number.isSafeInteger(limit) || limit < 0)) {
      throw new Error("Invalid admission maximum");
    }
  }
  if (!Number.isSafeInteger(limits.concurrency) || limits.concurrency <= 0) {
    throw new Error("Invalid upload concurrency");
  }
}
// Admission tests extension/MIME before size, without sniffing file contents.
function fileFailure(file: File, limits: UploadLimits): "type" | "size" | undefined {
  const tokens =
    limits.accept
      ?.split(",")
      .map((part) => part.trim().toLowerCase())
      .filter(Boolean) ?? [];
  if (
    tokens.length &&
    !tokens.some((token) => {
      if (token.startsWith(".")) {
        return file.name.toLowerCase().endsWith(token);
      }
      if (token.endsWith("/*")) {
        return file.type.toLowerCase().startsWith(token.slice(0, -1));
      }
      return file.type.toLowerCase() === token;
    })
  ) {
    return "type";
  }
  return limits.maxFileSize !== undefined &&
    limits.maxFileSize !== null &&
    file.size > limits.maxFileSize
    ? "size"
    : undefined;
}

// Projection retains raw records for display/correction; it does not validate the outer model shape.
export function readUploadRecords(value: unknown, multiple: boolean): readonly unknown[] {
  if (value === null || value === undefined) {
    return [];
  }
  return multiple && Array.isArray(value) ? value : [value];
}

// External values can carry malformed records or the same backend ID twice; both block submission.
export function getUploadValueIssue(
  value: unknown,
  multiple: boolean,
): "invalid" | "duplicate" | undefined {
  if (multiple && value !== null && value !== undefined && !Array.isArray(value)) {
    return "invalid";
  }
  const records = readUploadRecords(value, multiple);
  if (!records.every(isAttachment)) {
    return "invalid";
  }
  return new Set(records.map((record) => record.id)).size === records.length
    ? undefined
    : "duplicate";
}

// This component-private queue owns temporary attempts; successful values always come from native Form.
export function createUploadQueue<Attachment extends TenonFormUploadAttachment>(
  binding: {
    read: () => unknown;
    write: (values: unknown[]) => void;
    notify: () => void;
  },
  initial: UploadLimits,
  initialUpload: TenonFormUploadAdapter<Attachment>,
) {
  checkUploadLimits(initial);
  let limits = initial;
  let upload = initialUpload;
  let sequence = 0;
  let ticket = 0;
  let generation = 0;
  const items = new Map<number, Item>();
  const active = new Set<Attempt>();
  const committedOrder = new Map<string | number, number>();
  let rejections: readonly UploadRejection[] = [];
  // Retired generations and attempts never regain write permission.
  function current(item: Item, attempt: Attempt) {
    return (
      attempt.generation === generation && items.get(item.key) === item && item.attempt === attempt
    );
  }
  // Only the owning field is notified of temporary state changes.
  function changed() {
    binding.notify();
  }
  // Removing queued work frees its logical reservation without starting it.
  function remove(key: number) {
    const item = items.get(key);
    if (!item) {
      return;
    }
    items.delete(key);
    item.attempt?.controller.abort();
    changed();
    pump();
  }
  // Logical retirement precedes abort, while physical slots remain held until settlement.
  function cancelWork() {
    generation += 1;
    for (const item of items.values()) {
      item.attempt?.controller.abort();
    }
    items.clear();
    committedOrder.clear();
    changed();
  }
  // Successful results merge into current native values in admission order.
  function complete(item: Item, attempt: Attempt, result: Attachment) {
    if (!current(item, attempt)) {
      return;
    }
    const raw = binding.read();
    const before = readUploadRecords(raw, limits.multiple);
    if (!isAttachment(result)) {
      item.state = "failed";
      item.failure = "result";
      return;
    }
    // A backend that deduplicates returns the existing record; retrying would return it again.
    if (
      before.some(
        (value) =>
          value !== null && typeof value === "object" && "id" in value && value.id === result.id,
      )
    ) {
      items.delete(item.key);
      rejections = [...rejections, { file: item.file, reason: "duplicate" }];
      return;
    }
    if (limits.multiple) {
      if (raw !== null && raw !== undefined && !Array.isArray(raw)) {
        item.state = "failed";
        item.failure = "current";
        return;
      }
      const next = [...before];
      const index = next.findIndex(
        (value) => isAttachment(value) && (committedOrder.get(value.id) ?? -1) > item.order,
      );
      next.splice(index < 0 ? next.length : index, 0, result);
      committedOrder.set(result.id, item.order);
      binding.write(next);
    } else {
      binding.write([result]);
    }
    items.delete(item.key);
  }
  // FIFO admission uses physical active calls, including retired calls that ignore abort.
  function pump() {
    while (active.size < limits.concurrency) {
      const item = [...items.values()]
        .filter((candidate) => candidate.state === "queued")
        .sort((left, right) => left.ticket - right.ticket)[0];
      if (!item) {
        break;
      }
      const attempt: Attempt = { controller: new AbortController(), generation };
      item.attempt = attempt;
      item.state = "uploading";
      item.failure = undefined;
      item.progress = undefined;
      active.add(attempt);
      const adapter = upload;
      let request: Promise<Attachment>;
      try {
        request = adapter(item.file, {
          signal: attempt.controller.signal,
          onProgress(progress) {
            if (!current(item, attempt) || item.state !== "uploading") {
              return;
            }
            if (
              !Number.isFinite(progress.loaded) ||
              progress.loaded < 0 ||
              (progress.total !== undefined &&
                (!Number.isFinite(progress.total) ||
                  progress.total <= 0 ||
                  progress.loaded > progress.total))
            ) {
              return;
            }
            item.progress = {
              loaded: progress.loaded,
              ...(progress.total === undefined ? {} : { total: progress.total }),
            };
            changed();
          },
        });
      } catch (error) {
        request = Promise.reject(error);
      }
      void request
        .then(
          (result) => complete(item, attempt, result),
          () => {
            if (current(item, attempt)) {
              item.state = "failed";
              item.failure = "request";
            }
          },
        )
        .finally(() => {
          active.delete(attempt);
          changed();
          pump();
        });
      changed();
    }
  }
  return {
    getItems: () => [...items.values()].sort((left, right) => left.order - right.order),
    getRejections: () => rejections,
    // View projection reuses admission ordering without maintaining another committed collection.
    getDisplayOrder: (value: unknown) =>
      isAttachment(value) ? committedOrder.get(value.id) : undefined,
    configure(next: UploadLimits, adapter: TenonFormUploadAdapter<Attachment>) {
      checkUploadLimits(next);
      limits = next;
      upload = adapter;
      pump();
    },
    // Each selection replaces the previous notices; returned for the caller and kept for the view.
    admit(files: readonly File[]) {
      const rejected: UploadRejection[] = [];
      let acceptedSingle = false;
      for (const file of files) {
        const failure = fileFailure(file, limits);
        const records = readUploadRecords(binding.read(), limits.multiple);
        const logicalCount = limits.multiple
          ? records.length + items.size
          : Math.max(records.length ? 1 : 0, items.size ? 1 : 0);
        const projected = limits.multiple ? logicalCount + 1 : 1;
        if (
          failure ||
          (!limits.multiple && acceptedSingle) ||
          (limits.maxFileCount !== undefined &&
            limits.maxFileCount !== null &&
            projected > limits.maxFileCount)
        ) {
          rejected.push({ file, reason: failure ?? "count" });
          continue;
        }
        // One drop batch has one replacement slot, even when it contains several files.
        if (!limits.multiple) {
          cancelWork();
          acceptedSingle = true;
        }
        const key = ++sequence;
        items.set(key, { key, order: key, ticket: ++ticket, file, state: "queued" });
        changed();
        pump();
      }
      rejections = rejected;
      changed();
      return rejected;
    },
    retry(key: number) {
      const item = items.get(key);
      if (item?.state !== "failed") {
        return;
      }
      item.state = "queued";
      item.failure = undefined;
      item.ticket = ++ticket;
      changed();
      pump();
    },
    remove,
    retire() {
      rejections = [];
      cancelWork();
    },
  };
}

// Adapter results are checked before arrival; corrective removals keep malformed siblings untouched.
export function isUploadFieldValue<Model, Name extends UploadFieldName<Model>>(
  value: unknown,
  multiple: boolean,
  canRemove: boolean,
): value is DeepValue<Model, Name> {
  if (multiple) {
    return Array.isArray(value);
  }
  if (value === null) {
    return canRemove;
  }
  return isAttachment(value);
}
