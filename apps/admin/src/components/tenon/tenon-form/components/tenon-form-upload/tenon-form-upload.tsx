import {
  RiFileLine,
  RiImageLine,
  RiExternalLinkLine,
  RiCloseLine,
  RiRefreshLine,
  RiUpload2Line,
  RiTimeLine,
} from "@remixicon/react";
import type { DeepValue } from "@tanstack/react-form";
import { useId, useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import {
  Attachment,
  AttachmentMedia,
  AttachmentContent,
  AttachmentTitle,
  AttachmentDescription,
  AttachmentActions,
  AttachmentAction,
  AttachmentTrigger,
} from "#/components/ui/attachment.tsx";
import { Button } from "#/components/ui/button.tsx";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogClose,
  DialogFooter,
} from "#/components/ui/dialog.tsx";
import { Progress } from "#/components/ui/progress.tsx";
import { STATUS_ICONS } from "#/lib/constants/status-icon.constants.ts";

import { useTenonFormInteraction } from "../../hooks/use-tenon-form-scope.ts";
import type { useUploadField } from "../../hooks/use-upload-field.ts";
import type {
  UploadFieldName,
  TenonFormUploadAttachment,
} from "../../types/tenon-form-upload.types.ts";
import type { TenonControlAssociations } from "../tenon-form-field/tenon-form-field.tsx";
import { TenonFormValueSymbol } from "../tenon-form-value-symbol/tenon-form-value-symbol.tsx";
import { isAttachment, getUploadValueIssue, readUploadRecords } from "./utils/upload-queue.util.ts";
import type { UploadRejection } from "./utils/upload-queue.util.ts";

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
type UploadController = ReturnType<typeof useUploadField>;
// A row keeps Attachment's look with full names in a field-local grid; phones move its actions to a
// second line. Read-only titles take the 16px phone text of other read-only values.
const ROW_CLASS =
  "grid w-full max-w-full min-w-0 grid-cols-[auto_minmax(0,1fr)_auto] max-md:grid-cols-[auto_minmax(0,1fr)] forced-colors:data-[state=error]:border-double";
const MEDIA_CLASS = "forced-colors:border forced-colors:border-[CanvasText]";
const TITLE_CLASS =
  "wrap-anywhere whitespace-normal motion-reduce:animate-none max-md:in-[.tenon-form-read-only]:text-[max(16px,1rem)] max-md:in-[.tenon-form-read-only]:leading-normal";
const DESCRIPTION_CLASS = "wrap-anywhere whitespace-normal";
// On coarse pointers the 1.5rem action buttons sit 44px apart, so their touch targets meet.
const ACTIONS_CLASS =
  "flex-wrap justify-end max-md:col-2 pointer-coarse:gap-[calc(var(--spacing-tn-touch)-1.5rem)]";
// Progress exposes no indicator prop, so these reach its one part.
const PROGRESS_CLASS =
  "mt-2 data-indeterminate:animate-pulse motion-reduce:animate-none motion-reduce:**:data-indeterminate:animate-none **:data-[slot=progress-indicator]:transition-none [&_[data-slot=progress-indicator][data-indeterminate]]:w-full forced-colors:**:data-[slot=progress-indicator]:bg-[Highlight]";
const REJECTION_MESSAGES = {
  type: "form.upload.rejectType",
  size: "form.upload.rejectSize",
  count: "form.upload.rejectCount",
  duplicate: "form.upload.rejectDuplicate",
} as const satisfies Record<UploadRejection["reason"], string>;
type PendingItem = ReturnType<UploadController["queue"]["getItems"]>[number];
type UploadViewProps = {
  controller: UploadController;
  value: unknown;
  multiple: boolean;
  accept?: string;
  allowClear: boolean;
  canRemove: boolean;
  readOnly?: boolean;
  disabled?: boolean;
  controlProps?: TenonControlAssociations;
  onBlur?: () => void;
};

// Duplicate malformed entries need occurrence keys without rewriting their canonical identities.
function getOccurrenceKey(identity: string, counts: Map<string, number>): string {
  const occurrence = counts.get(identity) ?? 0;
  counts.set(identity, occurrence + 1);
  return `${identity}:${occurrence}`;
}
// Interleave current native successes with temporary attempts, reusing the queue's admission order.
function getUploadRows(
  records: readonly unknown[],
  pending: readonly PendingItem[],
  queue: UploadController["queue"],
) {
  const counts = new Map<string, number>();
  const committed = records.map((value, index) => {
    const identity = isAttachment(value) ? `${typeof value.id}:${value.id}` : "invalid";
    // Later copies of a backend ID are the ones to remove, so only they carry the marker.
    const isDuplicate = identity !== "invalid" && counts.has(identity);
    return {
      kind: "committed" as const,
      value,
      index,
      isDuplicate,
      key: `committed:${getOccurrenceKey(identity, counts)}`,
      order: queue.getDisplayOrder(value) ?? -1,
    };
  });
  const temporary = pending.map((item) => ({
    kind: "temporary" as const,
    item,
    key: `pending:${item.key}`,
    order: item.order,
  }));
  return [...committed, ...temporary].sort((left, right) => left.order - right.order);
}

// The semantic list contains official horizontal Attachment rows; viewing never changes values.
export function TenonFormUpload({
  controller,
  value,
  multiple,
  accept,
  allowClear,
  canRemove,
  readOnly = false,
  disabled: declaredDisabled = false,
  controlProps,
  onBlur,
}: UploadViewProps) {
  const interaction = useTenonFormInteraction();
  const disabled =
    declaredDisabled ||
    !interaction.isActive ||
    (interaction.isLocked && interaction.disablesWhenLocked);
  const { t } = useTranslation(["common"]);
  const fallbackId = useId(),
    picker = useRef<HTMLInputElement>(null),
    choose = useRef<HTMLButtonElement>(null),
    lastFocus = useRef<HTMLElement | null>(null),
    closePreview = useRef<HTMLButtonElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [preview, setPreview] = useState<{
    attachment: TenonFormUploadAttachment;
    origin: HTMLElement;
  } | null>(null);
  // A leaving or pending workflow retires the portal instead of reopening it after the lock.
  if ((!interaction.isActive || interaction.isLocked) && preview) {
    setPreview(null);
  }
  const [previewRevision, setPreviewRevision] = useState(0),
    [hasPreviewError, setHasPreviewError] = useState(false);
  const valueIssue = getUploadValueIssue(value, multiple);
  const records = readUploadRecords(value, multiple),
    isEditable = !readOnly && !disabled;
  // Queued work and rejections stay in view through a workflow lock; only the field's declared
  // read-only or disabled state hides them.
  const isQueueShown = !readOnly && !declaredDisabled;
  const pending = isQueueShown ? controller.items : [];
  const rejections = isQueueShown ? controller.rejections : [];
  const rows = getUploadRows(records, pending, controller.queue);
  const primaryPending = pending.find((item) => item.state === "failed") ?? pending[0];
  const rejectionCounts = new Map<string, number>();
  const activePreview =
    !disabled && preview && records.includes(preview.attachment) ? preview : null;
  const id = controlProps?.id ?? fallbackId;
  useLayoutEffect(() => {
    if (
      isEditable &&
      lastFocus.current &&
      !lastFocus.current.isConnected &&
      document.activeElement === document.body
    ) {
      choose.current?.focus();
    }
  }, [isEditable, value, pending.length]);
  // Native picker and ordinary-file drop share one admission path. Value changes check the live
  // workflow guard, since a same-event lock has not re-rendered the disabled props yet.
  function admit(files: readonly File[]) {
    if (!interaction.canInteract()) {
      return;
    }
    controller.admit(files);
  }
  // Explicit removal keeps focus on the stable picker action.
  function focusChoose() {
    choose.current?.focus();
  }
  // The dialog's final-focus owner restores the originating view action after its exit.
  function finishPreview() {
    setPreview(null);
  }
  return (
    <div
      className="**:aria-disabled:cursor-not-allowed"
      role="presentation"
      onFocusCapture={(event) => {
        if (event.target instanceof HTMLElement) {
          lastFocus.current = event.target;
        }
      }}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) {
          lastFocus.current = null;
          onBlur?.();
        }
      }}
      onDragOver={(event) => {
        if (
          isEditable &&
          event.dataTransfer.types.includes("Files") &&
          event.target instanceof Node &&
          event.currentTarget.contains(event.target)
        ) {
          event.preventDefault();
          setIsDragging(true);
        }
      }}
      onDragLeave={(event) => {
        if (
          !(event.relatedTarget instanceof Node) ||
          !event.currentTarget.contains(event.relatedTarget)
        ) {
          setIsDragging(false);
        }
      }}
      onDrop={(event) => {
        if (
          event.dataTransfer.types.includes("Files") &&
          event.target instanceof Node &&
          event.currentTarget.contains(event.target)
        ) {
          event.preventDefault();
          setIsDragging(false);
          if (isEditable) {
            admit([...event.dataTransfer.files]);
          }
        }
      }}
    >
      <div
        id={id}
        role="group"
        tabIndex={-1}
        data-form-composite=""
        className="grid min-w-0 gap-3"
        aria-labelledby={controlProps?.["aria-labelledby"]}
        aria-describedby={controlProps?.["aria-describedby"]}
        data-invalid={controlProps?.["aria-invalid"]}
        aria-disabled={disabled || undefined}
      >
        {!readOnly && (
          <div
            className="flex min-w-0 flex-wrap items-center gap-2 rounded-xl border border-dashed p-3 data-dragging:border-ring data-dragging:bg-muted"
            data-dragging={isDragging || undefined}
          >
            <Button
              ref={choose}
              id={`${id}-choose`}
              type="button"
              variant="outline"
              // Text-scale growth wraps the action within its field instead of spilling past the card.
              className="h-auto min-h-(--form-control-height) max-w-full min-w-0 wrap-anywhere whitespace-normal pointer-coarse:min-h-[max(var(--spacing-tn-touch),var(--form-control-height))]!"
              disabled={disabled}
              data-action={pending.length ? undefined : ""}
              aria-invalid={controlProps?.["aria-invalid"] && !pending.length}
              aria-describedby={controlProps?.["aria-describedby"]}
              onClick={() => picker.current?.click()}
            >
              <RiUpload2Line aria-hidden="true" />
              {t(multiple ? "form.upload.chooseMany" : "form.upload.chooseOne")}
            </Button>
            <span className="text-xs text-muted-foreground">{t("form.upload.drop")}</span>
            {/* A single field's item removal already clears it, so Clear-all is multiple-only. */}
            {allowClear && multiple && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={disabled || (!records.length && !pending.length)}
                onClick={() => {
                  if (!interaction.canInteract()) {
                    return;
                  }
                  focusChoose();
                  controller.clear();
                }}
              >
                {t("form.upload.clear")}
              </Button>
            )}
            <input
              ref={picker}
              type="file"
              hidden
              disabled={disabled}
              tabIndex={-1}
              multiple={multiple}
              accept={accept}
              aria-label={t(multiple ? "form.upload.chooseMany" : "form.upload.chooseOne")}
              onChange={(event) => {
                if (event.currentTarget.files) {
                  admit([...event.currentTarget.files]);
                }
                event.currentTarget.value = "";
              }}
            />
          </div>
        )}
        {!rows.length && <TenonFormValueSymbol type="empty" />}
        {rows.length > 0 && (
          <ul className="grid min-w-0 list-none gap-2 p-0" aria-label={t("form.upload.files")}>
            {rows.map((row) =>
              row.kind === "committed" ? (
                <li key={row.key}>
                  <CommittedRow
                    value={row.value}
                    isDuplicate={row.isDuplicate}
                    disabled={disabled}
                    readOnly={readOnly}
                    canRemove={canRemove}
                    remove={() => {
                      if (!interaction.canInteract()) {
                        return;
                      }
                      focusChoose();
                      controller.remove(row.index);
                    }}
                    preview={(attachment, origin) => {
                      if (!interaction.canInteract()) {
                        return;
                      }
                      setHasPreviewError(false);
                      setPreviewRevision(0);
                      setPreview({ attachment, origin });
                    }}
                  />
                </li>
              ) : (
                <li key={row.key}>
                  <PendingRow
                    item={row.item}
                    queue={controller.queue}
                    focusChoose={focusChoose}
                    invalid={
                      controlProps?.["aria-invalid"] === true &&
                      primaryPending?.key === row.item.key
                    }
                    describedBy={controlProps?.["aria-describedby"]}
                  />
                </li>
              ),
            )}
          </ul>
        )}
        {valueIssue && (
          <p className="text-sm text-tn-error-fg">
            {t(valueIssue === "duplicate" ? "form.upload.duplicates" : "form.upload.invalid")}
          </p>
        )}
        {rejections.length > 0 && (
          <ul className="grid list-none gap-1 p-0 text-sm text-tn-error-fg">
            {rejections.map(({ file, reason }) => {
              const message = REJECTION_MESSAGES[reason];
              return (
                <li key={getOccurrenceKey(`${file.name}:${reason}`, rejectionCounts)}>
                  {t(message, { name: file.name })}
                </li>
              );
            })}
          </ul>
        )}
        <Dialog
          open={activePreview !== null}
          onOpenChange={(open) => {
            if (!open) {
              finishPreview();
            }
          }}
        >
          {activePreview && (
            <DialogContent
              showCloseButton={false}
              className="tenon-upload-dialog sm:max-w-3xl"
              finalFocus={() =>
                activePreview.origin.isConnected && !disabled
                  ? activePreview.origin
                  : choose.current
              }
            >
              <div className="flex min-w-0 items-start justify-between gap-3">
                <DialogTitle className="min-w-0 pr-2 wrap-anywhere">
                  {activePreview.attachment.name || activePreview.attachment.originalName}
                </DialogTitle>
                <DialogClose
                  aria-label={t("actions.close")}
                  render={
                    <Button
                      ref={closePreview}
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label={t("actions.close")}
                    />
                  }
                >
                  <RiCloseLine aria-hidden="true" />
                </DialogClose>
              </div>
              {hasPreviewError ? (
                <div className="grid justify-items-center gap-3 rounded-lg bg-muted p-5 text-center">
                  <STATUS_ICONS.error.line aria-hidden="true" />
                  <p>{t("form.upload.previewFailed")}</p>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      closePreview.current?.focus();
                      setHasPreviewError(false);
                      setPreviewRevision((version) => version + 1);
                    }}
                  >
                    {t("form.upload.retryPreview")}
                  </Button>
                </div>
              ) : (
                <img
                  key={previewRevision}
                  src={activePreview.attachment.url}
                  alt={activePreview.attachment.name || activePreview.attachment.originalName}
                  className="max-h-[60dvh] max-w-full self-center object-contain"
                  onError={() => setHasPreviewError(true)}
                />
              )}
              <DialogFooter className="flex-wrap">
                <Button
                  type="button"
                  nativeButton={false}
                  variant="outline"
                  render={
                    <a
                      href={activePreview.attachment.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={t("form.upload.original")}
                    />
                  }
                >
                  {t("form.upload.original")}
                </Button>
                <DialogClose render={<Button type="button" aria-label={t("actions.close")} />}>
                  {t("actions.close")}
                </DialogClose>
              </DialogFooter>
            </DialogContent>
          )}
        </Dialog>
      </div>
    </div>
  );
}

// Pending rows report real request state and retain explicit recovery actions.
function PendingRow({
  item,
  queue,
  focusChoose,
  invalid,
  describedBy,
}: {
  item: PendingItem;
  queue: UploadController["queue"];
  focusChoose: () => void;
  invalid: boolean;
  describedBy?: string;
}) {
  const { t } = useTranslation(["common"]);
  const interaction = useTenonFormInteraction();
  let state: "idle" | "error" | "uploading" = "uploading";
  let Icon = RiFileLine;
  let description = t("form.upload.uploading");
  if (item.state === "queued") {
    state = "idle";
    Icon = RiTimeLine;
    description = t("form.upload.queued");
  }
  if (item.state === "failed") {
    state = "error";
    Icon = STATUS_ICONS.error.line;
    description = t("form.upload.requestFailed");
    if (item.failure === "result") {
      description = t("form.upload.resultFailed");
    }
    if (item.failure === "current") {
      description = t("form.upload.currentValueFailed");
    }
  }
  if (item.state === "uploading" && item.progress?.total) {
    description = t("form.upload.bytes", {
      loaded: formatBytes(item.progress.loaded),
      total: formatBytes(item.progress.total),
    });
  }
  return (
    <Attachment
      state={state}
      className={ROW_CLASS}
      data-upload-pending=""
      data-upload-state={item.state}
    >
      <AttachmentMedia className={MEDIA_CLASS}>
        <Icon aria-hidden="true" />
      </AttachmentMedia>
      <AttachmentContent>
        <AttachmentTitle className={TITLE_CLASS}>{item.file.name}</AttachmentTitle>
        <AttachmentDescription className={DESCRIPTION_CLASS}>{description}</AttachmentDescription>
        {item.state === "uploading" && (
          <Progress
            value={item.progress?.total ? (item.progress.loaded / item.progress.total) * 100 : null}
            aria-label={t("form.upload.progress", { name: item.file.name })}
            className={PROGRESS_CLASS}
          />
        )}
      </AttachmentContent>
      <AttachmentActions className={ACTIONS_CLASS}>
        {item.state === "failed" && (
          <AttachmentAction
            type="button"
            data-option=""
            aria-invalid={invalid}
            aria-describedby={describedBy}
            aria-label={t("form.upload.retry", { name: item.file.name })}
            onClick={(event) => {
              // A same-event workflow lock has not re-rendered the fieldset's disabled state yet.
              if (!interaction.canInteract()) {
                return;
              }
              const recovery =
                event.currentTarget.parentElement?.querySelector("[data-upload-remove]");
              if (recovery instanceof HTMLElement) {
                recovery.focus();
              }
              queue.retry(item.key);
            }}
          >
            <RiRefreshLine aria-hidden="true" />
          </AttachmentAction>
        )}
        <AttachmentAction
          type="button"
          data-action=""
          data-upload-remove=""
          aria-invalid={invalid && item.state !== "failed"}
          aria-describedby={describedBy}
          aria-label={t("form.upload.remove", { name: item.file.name })}
          onClick={() => {
            if (!interaction.canInteract()) {
              return;
            }
            focusChoose();
            queue.remove(item.key);
          }}
        >
          <RiCloseLine aria-hidden="true" />
        </AttachmentAction>
      </AttachmentActions>
    </Attachment>
  );
}

// A malformed or repeated external record remains visible and removable without inventing metadata.
function CommittedRow({
  value,
  isDuplicate,
  disabled,
  readOnly,
  canRemove,
  remove,
  preview,
}: {
  value: unknown;
  isDuplicate: boolean;
  disabled: boolean;
  readOnly: boolean;
  canRemove: boolean;
  remove: () => void;
  preview: (attachment: TenonFormUploadAttachment, origin: HTMLElement) => void;
}) {
  const { t } = useTranslation(["common"]);
  const [failedSource, setFailedSource] = useState<string>();
  const attachment = isAttachment(value) ? value : undefined;
  const name = attachment?.name || attachment?.originalName || t("form.upload.invalidFile");
  const isImage = attachment?.mimeType?.toLowerCase().startsWith("image/") ?? false;
  const thumbnail = attachment?.thumbnailUrl ?? (isImage ? attachment?.url : undefined);
  const hasThumbnail = thumbnail !== undefined && failedSource !== thumbnail;
  const FallbackIcon = isImage ? RiImageLine : RiFileLine;
  let description = t("form.upload.invalid");
  if (attachment) {
    const parts: string[] = [];
    if (attachment.size !== undefined) {
      parts.push(formatBytes(attachment.size));
    }
    let status = t("form.upload.done");
    if (thumbnail && failedSource === thumbnail) {
      status = t("form.upload.thumbnailFailed");
    }
    if (isDuplicate) {
      status = t("form.upload.duplicate");
    }
    parts.push(status);
    description = parts.join(" · ");
  }
  return (
    <Attachment
      state={attachment && !isDuplicate ? "done" : "error"}
      className={ROW_CLASS}
      data-upload-committed=""
      data-upload-duplicate={isDuplicate || undefined}
    >
      <AttachmentMedia variant={hasThumbnail ? "image" : "icon"} className={MEDIA_CLASS}>
        {hasThumbnail ? (
          <img src={thumbnail} alt="" onError={() => setFailedSource(thumbnail)} />
        ) : (
          <FallbackIcon aria-hidden="true" />
        )}
      </AttachmentMedia>
      <AttachmentContent>
        <AttachmentTitle className={TITLE_CLASS}>{name}</AttachmentTitle>
        {attachment?.name && attachment.name !== attachment.originalName && (
          <AttachmentDescription className={DESCRIPTION_CLASS}>
            {t("form.upload.originalName", { name: attachment.originalName })}
          </AttachmentDescription>
        )}
        <AttachmentDescription className={DESCRIPTION_CLASS}>{description}</AttachmentDescription>
      </AttachmentContent>
      {attachment && isImage && !disabled && (
        <AttachmentTrigger
          aria-label={t("form.upload.preview", { name })}
          onClick={(event) => preview(attachment, event.currentTarget)}
        />
      )}
      <AttachmentActions className={ACTIONS_CLASS}>
        {attachment && (
          <AttachmentAction
            type="button"
            nativeButton={disabled}
            disabled={disabled}
            aria-label={t("form.upload.open", { name })}
            render={
              disabled ? undefined : (
                <a
                  href={attachment.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={t("form.upload.open", { name })}
                />
              )
            }
          >
            <RiExternalLinkLine aria-hidden="true" />
          </AttachmentAction>
        )}
        {!readOnly && canRemove && (
          <AttachmentAction
            type="button"
            disabled={disabled}
            aria-label={t("form.upload.remove", { name })}
            onClick={remove}
          >
            <RiCloseLine aria-hidden="true" />
          </AttachmentAction>
        )}
      </AttachmentActions>
    </Attachment>
  );
}

// Byte units are presentation only; admission and progress retain exact numeric bytes.
function formatBytes(value: number): string {
  if (value < 1024) {
    return `${value} B`;
  }
  return value < 1048576
    ? `${Math.round(value / 102.4) / 10} KB`
    : `${Math.round(value / 104857.6) / 10} MB`;
}
