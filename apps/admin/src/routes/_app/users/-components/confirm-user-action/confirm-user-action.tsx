import { RiLoader4Line } from "@remixicon/react";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { FormMessage } from "#/components/form/form-message/form-message.tsx";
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
import { useDeleteUser } from "#/lib/apis/user/delete-user.api.ts";
import { useDisableUser } from "#/lib/apis/user/disable-user.api.ts";
import { isUnconfirmedWrite } from "#/lib/utils/error-message.util.ts";
import type { User } from "@tenon/contracts";
import { TENON_ERRORS, TenonRemoteException } from "@tenon/exceptions";
type ConfirmUserActionProps = {
  operation: "disable" | "delete";
  user: User;
  onClose: () => void;
  onAcknowledged: (operation: "disable" | "delete", userId: string, name: string) => void;
  onRefresh: () => void;
  finalFocus: () => HTMLElement | null;
};
// Reversible destructive actions explain their consequence and focus Cancel before any request.
export function ConfirmUserAction({
  operation,
  user,
  onClose,
  onAcknowledged,
  onRefresh,
  finalFocus,
}: ConfirmUserActionProps) {
  const { t } = useTranslation(["user", "common"]);
  const disable = useDisableUser();
  const remove = useDeleteUser();
  const [error, setError] = useState<unknown>();
  const hasAcknowledged = useRef(false);
  const cancel = useRef<HTMLButtonElement>(null);
  const isPending = disable.isPending || remove.isPending;
  const isStateConflict =
    error instanceof TenonRemoteException &&
    (error.code === TENON_ERRORS.USER_STATE_CONFLICT.code ||
      error.code === TENON_ERRORS.USER_PROTECTED.code ||
      error.code === TENON_ERRORS.NOT_FOUND.code);
  async function confirm() {
    if (isPending || hasAcknowledged.current || isUnconfirmedWrite(error) || isStateConflict) {
      return;
    }
    setError(undefined);
    try {
      await (operation === "disable" ? disable : remove).mutateAsync(
        { userId: user.id },
        (output) => {
          hasAcknowledged.current = true;
          onAcknowledged(operation, output.userId, user.name);
        },
      );
      onClose();
    } catch (failure) {
      setError(failure);
    }
  }
  return (
    <AlertDialog
      open
      onOpenChange={(open, details) => {
        if (!open) {
          if (isPending) {
            details.cancel();
          } else {
            onClose();
          }
        }
      }}
    >
      <AlertDialogContent initialFocus={cancel} finalFocus={finalFocus}>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {t(operation === "disable" ? "confirm.disableTitle" : "confirm.deleteTitle", {
              name: user.name,
            })}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {t(
              operation === "disable" ? "confirm.disableDescription" : "confirm.deleteDescription",
              { name: user.name },
            )}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <div className="flex min-w-0 items-center gap-2.5 rounded-lg bg-muted/60 px-3 py-2.5">
          <span
            className="grid size-7 shrink-0 place-items-center rounded-full bg-panel text-xs"
            aria-hidden="true"
          >
            {user.name.charAt(0)}
          </span>
          <div className="grid min-w-0 text-sm">
            <span className="truncate">{user.name}</span>
            <span className="truncate text-muted-foreground">{user.email}</span>
          </div>
        </div>
        <FormMessage
          className="mb-0"
          tone="error"
          error={error}
          message={isStateConflict ? t("feedback.stateChanged") : undefined}
          recovery={
            <Button
              type="button"
              variant="link"
              className="mt-2 h-10 px-0 pointer-coarse:h-11"
              onClick={onRefresh}
            >
              {t("common:actions.refreshList")}
            </Button>
          }
        />
        <AlertDialogFooter>
          <AlertDialogCancel ref={cancel} disabled={isPending}>
            {t(
              isStateConflict || isUnconfirmedWrite(error)
                ? "common:actions.close"
                : "common:actions.cancel",
            )}
          </AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={
              isPending ||
              disable.isSuccess ||
              remove.isSuccess ||
              isUnconfirmedWrite(error) ||
              isStateConflict
            }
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
            {t(`actions.${operation}`)}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
