import NiceModal from "@ebay/nice-modal-react";
import { RiLoader4Line } from "@remixicon/react";
import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { FormMessage } from "#/components/form/form-message/form-message.tsx";
import type {
  TableAcknowledgement,
  TableDialogProps,
} from "#/components/tenon/tenon-table/hooks/use-table-actions.ts";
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
import { isUnconfirmedWrite } from "#/lib/utils/error-message.util.ts";

type ConfirmDialogProps = TableDialogProps<{
  title: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  tone: "neutral" | "destructive";
  confirmLabel: string;
  onConfirm: (acknowledge: (value: TableAcknowledgement) => void) => Promise<void>;
}>;
// Confirmation protects pending writes, while failures remain visible and retryable inside the popup.
export function ConfirmDialog({
  title,
  description,
  children,
  tone,
  confirmLabel,
  onConfirm,
  onAcknowledged,
  returnFocus,
}: ConfirmDialogProps) {
  const modal = NiceModal.useModal();
  const { resolve, resolveHide } = modal;
  const isMounted = useRef(false);
  // NiceModal's dispatcher is global; a retired completion must not control a replacement popup.
  useEffect(() => {
    isMounted.current = true;
    return () => {
      isMounted.current = false;
      // StrictMode immediately remounts the same owner; only real retirement settles callbacks.
      queueMicrotask(() => {
        if (!isMounted.current) {
          resolve();
          resolveHide();
        }
      });
    };
  }, [resolve, resolveHide]);
  const { t } = useTranslation(["common"]);
  const cancel = useRef<HTMLButtonElement>(null);
  const isSubmitting = useRef(false);
  const hasAcknowledged = useRef(false);
  const [isAcknowledged, setIsAcknowledged] = useState(false);
  const [isPending, setIsPending] = useState(false);
  const [error, setError] = useState<unknown>();
  // The synchronous guard prevents duplicate requests before pending state paints.
  async function confirm() {
    if (isSubmitting.current || hasAcknowledged.current) {
      return;
    }
    isSubmitting.current = true;
    setIsPending(true);
    setError(undefined);
    try {
      await onConfirm((value) => {
        if (!isMounted.current) {
          return;
        }
        hasAcknowledged.current = true;
        setIsAcknowledged(true);
        onAcknowledged?.(value);
      });
      if (isMounted.current && hasAcknowledged.current) {
        modal.resolve();
        void modal.hide();
      }
    } catch (failure) {
      if (isMounted.current) {
        setError(failure);
      }
    } finally {
      isSubmitting.current = false;
      if (isMounted.current) {
        setIsPending(false);
      }
    }
  }
  return (
    <AlertDialog
      open={modal.visible}
      onOpenChange={(open, details) => {
        if (!open) {
          if (isSubmitting.current) {
            details.cancel();
          } else {
            modal.resolve();
            void modal.hide();
          }
        }
      }}
      onOpenChangeComplete={(open) => {
        if (!open && isMounted.current) {
          modal.resolveHide();
          modal.remove();
        }
      }}
    >
      <AlertDialogContent initialFocus={cancel} finalFocus={returnFocus}>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          {description && <AlertDialogDescription>{description}</AlertDialogDescription>}
        </AlertDialogHeader>
        {children}
        <FormMessage
          className="mb-0"
          tone="error"
          error={error}
          message={isUnconfirmedWrite(error) ? t("errors.listWriteUnconfirmed") : undefined}
          recovery={<></>}
        />
        <AlertDialogFooter>
          <AlertDialogCancel ref={cancel} disabled={isPending} className="h-10 pointer-coarse:h-11">
            {t("actions.cancel")}
          </AlertDialogCancel>
          <AlertDialogAction
            variant={tone === "destructive" ? "destructive" : "default"}
            className="h-10 pointer-coarse:h-11"
            disabled={isPending || isAcknowledged}
            focusableWhenDisabled
            aria-busy={isPending}
            onClick={() => void confirm()}
          >
            {isPending && (
              <RiLoader4Line
                aria-hidden="true"
                className="animate-spin motion-reduce:animate-none"
              />
            )}
            {confirmLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
