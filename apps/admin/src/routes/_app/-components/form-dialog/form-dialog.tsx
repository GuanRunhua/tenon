import NiceModal from "@ebay/nice-modal-react";
import { useSelector, getBy } from "@tanstack/react-form";
import type {
  DeepKeys,
  FormApi,
  FormValidateOrFn,
  FormAsyncValidateOrFn,
} from "@tanstack/react-form";
import { cn } from "cn";
import { useCallback, useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { FormMessage } from "#/components/form/form-message/form-message.tsx";
import { FormPresentation } from "#/components/form/form-presentation/form-presentation.tsx";
import { SubmitButton } from "#/components/form/submit-button/submit-button.tsx";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogCancel,
  AlertDialogAction,
} from "#/components/ui/alert-dialog.tsx";
import { Button } from "#/components/ui/button.tsx";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "#/components/ui/dialog.tsx";
import { isUnconfirmedWrite } from "#/lib/utils/error-message.util.ts";
import { getFormErrors } from "#/lib/utils/form-error.util.ts";
import type { FormFieldError } from "#/lib/utils/form-error.util.ts";
import type {
  TableAcknowledgement,
  TableDialogProps,
} from "#/routes/_app/-hooks/use-table-actions.ts";
import type { TenonErrorCode } from "@tenon/exceptions";

export type FormAcknowledgement = TableAcknowledgement & {
  result?: ReactNode | ((close: () => void) => ReactNode);
};
type FormDialogProps<
  Values,
  Mount extends undefined | FormValidateOrFn<Values>,
  Change extends undefined | FormValidateOrFn<Values>,
  ChangeAsync extends undefined | FormAsyncValidateOrFn<Values>,
  Blur extends undefined | FormValidateOrFn<Values>,
  BlurAsync extends undefined | FormAsyncValidateOrFn<Values>,
  Submit extends undefined | FormValidateOrFn<Values>,
  SubmitAsync extends undefined | FormAsyncValidateOrFn<Values>,
  Dynamic extends undefined | FormValidateOrFn<Values>,
  DynamicAsync extends undefined | FormAsyncValidateOrFn<Values>,
  Server extends undefined | FormAsyncValidateOrFn<Values>,
  SubmitMeta,
> = TableDialogProps<{
  form: FormApi<
    Values,
    Mount,
    Change,
    ChangeAsync,
    Blur,
    BlurAsync,
    Submit,
    SubmitAsync,
    Dynamic,
    DynamicAsync,
    Server,
    SubmitMeta
  >;
  title: ReactNode;
  description?: ReactNode;
  children: ReactNode;
  fieldErrors?: Partial<Record<TenonErrorCode, DeepKeys<Values>>>;
  onSubmit: (value: Values, acknowledge: (value: FormAcknowledgement) => void) => Promise<void>;
  submitLabel: string;
  submitTone?: "destructive";
  submitDisabled?: boolean;
  className?: string;
  bodyClassName?: string;
  fieldsClassName?: string;
  unconfirmedFeedback?: { message: ReactNode; recovery: ReactNode };
  /** Arranges the footer from the shell's own buttons plus the caller's; DialogClose keeps its close guards. */
  renderActions?: (actions: { cancel: ReactNode; submit: ReactNode }) => ReactNode;
}>;
// The shell owns submission and acknowledgement; module fields keep their actual FormApi inference.
export function FormDialog<
  Values,
  Mount extends undefined | FormValidateOrFn<Values>,
  Change extends undefined | FormValidateOrFn<Values>,
  ChangeAsync extends undefined | FormAsyncValidateOrFn<Values>,
  Blur extends undefined | FormValidateOrFn<Values>,
  BlurAsync extends undefined | FormAsyncValidateOrFn<Values>,
  Submit extends undefined | FormValidateOrFn<Values>,
  SubmitAsync extends undefined | FormAsyncValidateOrFn<Values>,
  Dynamic extends undefined | FormValidateOrFn<Values>,
  DynamicAsync extends undefined | FormAsyncValidateOrFn<Values>,
  Server extends undefined | FormAsyncValidateOrFn<Values>,
  SubmitMeta,
>({
  form,
  title,
  description,
  children,
  fieldErrors,
  onSubmit,
  submitLabel,
  submitTone,
  submitDisabled,
  className,
  bodyClassName,
  fieldsClassName,
  unconfirmedFeedback,
  renderActions,
  onAcknowledged,
  returnFocus,
}: FormDialogProps<
  Values,
  Mount,
  Change,
  ChangeAsync,
  Blur,
  BlurAsync,
  Submit,
  SubmitAsync,
  Dynamic,
  DynamicAsync,
  Server,
  SubmitMeta
>) {
  const modal = NiceModal.useModal();
  const { resolve, resolveHide } = modal;
  const [owner] = useState(() => {
    let isMounted = false;
    let isSubmitting = false;
    return {
      isMounted: () => isMounted,
      isSubmitting: () => isSubmitting,
      setMounted(value: boolean) {
        isMounted = value;
      },
      setSubmitting(value: boolean) {
        isSubmitting = value;
      },
    };
  });
  // NiceModal's dispatcher is global; a retired completion must not control a replacement popup.
  useEffect(() => {
    owner.setMounted(true);
    return () => {
      owner.setMounted(false);
      // StrictMode immediately remounts the same owner; only real retirement settles callbacks.
      queueMicrotask(() => {
        if (!owner.isMounted()) {
          resolve();
          resolveHide();
        }
      });
    };
  }, [owner, resolve, resolveHide]);
  const { t } = useTranslation(["common"]);
  const [error, setError] = useState<unknown>();
  const [isPending, setIsPending] = useState(false);
  const [result, setResult] = useState<FormAcknowledgement["result"]>();
  const [isDiscardOpen, setIsDiscardOpen] = useState(false);
  const keepEditing = useRef<HTMLButtonElement>(null);
  const serverValues = useRef(new Map<string, unknown>());
  const hasAcknowledged = useRef(false);
  const [isAcknowledged, setIsAcknowledged] = useState(false);
  const canSubmit = useSelector(form.store, (state) => state.canSubmit);
  // Registered keys are checked against live FormApi metadata before updating server errors.
  const isRegistered = useCallback(
    (name: string): name is DeepKeys<Values> => Object.hasOwn(form.state.fieldMeta, name),
    [form],
  );
  useEffect(() => {
    const subscription = form.store.subscribe(() => {
      for (const [name, value] of serverValues.current) {
        const current: unknown = getBy(form.state.values, name);
        if (isRegistered(name) && !Object.is(current, value)) {
          serverValues.current.delete(name);
          form.setFieldMeta(name, (previous) => ({
            ...previous,
            errorMap: { ...previous.errorMap, onServer: undefined },
          }));
        }
      }
    });
    return () => subscription.unsubscribe();
  }, [form, isRegistered]);
  // Hide retains the result during its exit; removal then drops every local credential.
  function close() {
    if (!owner.isMounted()) {
      return;
    }
    form.reset();
    modal.resolve();
    void modal.hide();
  }
  // Result content may offer its own Done button; it shares the shell's pending-close guard.
  function closeResult() {
    if (!owner.isSubmitting()) {
      close();
    }
  }
  // Only an unacknowledged dirty draft needs a discard decision.
  function requestClose() {
    if (owner.isSubmitting()) {
      return;
    }
    if (!hasAcknowledged.current && form.state.isDirty) {
      setIsDiscardOpen(true);
    } else {
      close();
    }
  }
  // Validate the caller's real form before writing and keep confirmed results separate from later failures.
  async function submit() {
    if (owner.isSubmitting() || hasAcknowledged.current || submitDisabled) {
      return;
    }
    owner.setSubmitting(true);
    setIsPending(true);
    setError(undefined);
    try {
      await form.handleSubmit();
      if (!owner.isMounted() || !form.state.isValid) {
        return;
      }
      let hasResult = false;
      await onSubmit(form.state.values, (acknowledgement) => {
        if (!owner.isMounted()) {
          return;
        }
        hasResult = acknowledgement.result !== undefined;
        hasAcknowledged.current = true;
        setIsAcknowledged(true);
        setResult(() => acknowledgement.result);
        form.reset();
        onAcknowledged?.(acknowledgement);
      });
      if (hasAcknowledged.current && !hasResult) {
        close();
      }
    } catch (failure) {
      if (!owner.isMounted()) {
        return;
      }
      if (hasAcknowledged.current) {
        setError(failure);
      } else {
        const fields: Record<string, FormFieldError[]> = Object.fromEntries(
          Object.keys(form.state.fieldMeta)
            .filter((name) => isRegistered(name) && Boolean(form.getFieldInfo(name).instance))
            .map((name) => [name, []]),
        );
        const bindings = Object.fromEntries(
          Object.entries(fieldErrors ?? {}).filter(
            ([_code, name]) => typeof name === "string" && Object.hasOwn(fields, name),
          ),
        );
        const mapped = getFormErrors(failure, fields, bindings);
        setError(mapped.formError);
        for (const [name, errors] of Object.entries(mapped.fields)) {
          if (isRegistered(name)) {
            if (errors.length) {
              serverValues.current.set(name, getBy(form.state.values, name));
            }
            form.setFieldMeta(name, (previous) => ({
              ...previous,
              errorMap: { ...previous.errorMap, onServer: errors.length ? errors : undefined },
            }));
          }
        }
      }
    } finally {
      owner.setSubmitting(false);
      if (owner.isMounted()) {
        setIsPending(false);
      }
    }
  }
  const cancelAction = (
    <Button
      type="button"
      data-form-action=""
      variant="outline"
      className="h-10 pointer-coarse:h-11"
      disabled={isPending}
      onClick={requestClose}
    >
      {t(isAcknowledged ? "actions.close" : "actions.cancel")}
    </Button>
  );
  const submitAction = (
    <SubmitButton
      className="sm:w-auto"
      variant={submitTone}
      isPending={isPending}
      isDisabled={isAcknowledged || submitDisabled || !canSubmit}
    >
      {submitLabel}
    </SubmitButton>
  );
  return (
    <Dialog
      open={modal.visible}
      onOpenChange={(open, details) => {
        if (!open) {
          if (owner.isSubmitting()) {
            details.cancel();
          } else {
            details.cancel();
            requestClose();
          }
        }
      }}
      onOpenChangeComplete={(open) => {
        if (!open && owner.isMounted()) {
          modal.resolveHide();
          modal.remove();
        }
      }}
    >
      <DialogContent
        showCloseButton={false}
        finalFocus={returnFocus}
        className={cn(
          "[&_button]:focus-visible:ring-2 [&_button]:focus-visible:ring-ring [&_input]:focus-visible:ring-2 [&_input]:focus-visible:ring-ring",
          className,
        )}
      >
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description && <DialogDescription>{description}</DialogDescription>}
        </DialogHeader>
        {result !== undefined ? (
          <>
            <FormMessage tone="error" error={error} recovery={<></>} />
            {typeof result === "function" ? (
              result(closeResult)
            ) : (
              <>
                {result}
                <DialogFooter>
                  <Button
                    type="button"
                    variant="outline"
                    className="h-10 pointer-coarse:h-11"
                    disabled={isPending}
                    onClick={closeResult}
                  >
                    {t("actions.close")}
                  </Button>
                </DialogFooter>
              </>
            )}
          </>
        ) : (
          <FormPresentation className="contents">
            <form
              noValidate
              className="contents"
              onSubmit={(event) => {
                event.preventDefault();
                void submit();
              }}
            >
              <div className={bodyClassName}>
                <FormMessage
                  tone="error"
                  error={error}
                  message={
                    isUnconfirmedWrite(error)
                      ? (unconfirmedFeedback?.message ?? t("errors.listWriteUnconfirmed"))
                      : undefined
                  }
                  recovery={unconfirmedFeedback?.recovery ?? <></>}
                />
                <fieldset
                  disabled={isPending || isAcknowledged}
                  className={fieldsClassName ?? "grid gap-5"}
                >
                  {children}
                </fieldset>
              </div>
              <DialogFooter>
                {renderActions ? (
                  renderActions({ cancel: cancelAction, submit: submitAction })
                ) : (
                  <>
                    {cancelAction}
                    {submitAction}
                  </>
                )}
              </DialogFooter>
            </form>
          </FormPresentation>
        )}
      </DialogContent>
      <AlertDialog open={isDiscardOpen} onOpenChange={setIsDiscardOpen}>
        <AlertDialogContent initialFocus={keepEditing}>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("discard.title")}</AlertDialogTitle>
            <AlertDialogDescription>{t("discard.description")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel ref={keepEditing}>{t("actions.keepEditing")}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                setIsDiscardOpen(false);
                close();
              }}
            >
              {t("actions.discard")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Dialog>
  );
}
