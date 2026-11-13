import NiceModal from "@ebay/nice-modal-react";
import { RiLoader4Line } from "@remixicon/react";
import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { FormMessage } from "#/components/form/form-message/form-message.tsx";
import type {
  TableAcknowledgement,
  TableDialogProps,
} from "#/components/tenon/tenon-table/hooks/use-table-actions.tsx";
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
  onConfirm: (
    acknowledge: (value: TableAcknowledgement) => void,
    idempotencyKey: string,
  ) => Promise<void>;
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
  const idempotencyKey = useRef<string | undefined>(undefined);
  const hasAcknowledged = useRef(false);
  const [isAcknowledged, setIsAcknowledged] = useState(false);
  const [isPending, setIsPending] = useState(false);
  const [error, setError] = useState<unknown>();
  // One open action keeps its key only after an unconfirmed attempt; pending work stays guarded.
  async function confirm() {
    if (isSubmitting.current || hasAcknowledged.current) {
      return;
    }
    isSubmitting.current = true;
    setIsPending(true);
    setError(undefined);
    const key = (idempotencyKey.current ??= crypto.randomUUID());
    try {
      await onConfirm((value) => {
        if (!isMounted.current) {
          return;
        }
        hasAcknowledged.current = true;
        setIsAcknowledged(true);
        onAcknowledged?.(value);
      }, key);
      idempotencyKey.current = undefined;
      if (isMounted.current && hasAcknowledged.current) {
        modal.resolve();
        void modal.hide();
      }
    } catch (failure) {
      if (!isUnconfirmedWrite(failure)) {
        idempotencyKey.current = undefined;
      }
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
            idempotencyKey.current = undefined;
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
        <FormMessage className="mb-0" tone="error" error={error} recovery={false} />
        <AlertDialogFooter>
          <AlertDialogCancel ref={cancel} disabled={isPending} className="pointer-coarse:h-11">
            {t("actions.cancel")}
          </AlertDialogCancel>
          <AlertDialogAction
            variant={tone === "destructive" ? "destructive" : "default"}
            className="pointer-coarse:h-11"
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
