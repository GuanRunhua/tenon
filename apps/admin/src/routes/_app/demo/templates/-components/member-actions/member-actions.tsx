import NiceModal from "@ebay/nice-modal-react";
import {
  RiLockUnlockLine,
  RiLogoutBoxRLine,
  RiMoreLine,
  RiPencilLine,
  RiUserFollowLine,
  RiUserForbidLine,
} from "@remixicon/react";
import { useRef } from "react";
import { useTranslation } from "react-i18next";

import type { TableAcknowledgement } from "#/components/tenon/tenon-table/hooks/use-table-actions.ts";
import { Button } from "#/components/ui/button.tsx";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "#/components/ui/dropdown-menu.tsx";
import { message } from "#/lib/instances/message.instance.ts";
import { ConfirmDialog } from "#/routes/_app/-components/confirm-dialog/confirm-dialog.tsx";

// The shared management confirmation, opened as a NiceModal like the Users dialogs.
const SampleConfirmDialog = NiceModal.create(ConfirmDialog);
const MENU_ITEM = "min-h-9 gap-2 px-2 pointer-coarse:min-h-11";

type MemberActionsProps = {
  name: string;
  isDisabled: boolean;
  onDisabledChange: (isDisabled: boolean) => void;
};

// The detail header's actions: the primary Edit stays a button, and secondary and destructive
// operations sit in the More menu, grouped as the Users row actions are. Each confirms first.
export function MemberActions({ name, isDisabled, onDisabledChange }: MemberActionsProps) {
  const { t } = useTranslation(["demo"]);
  const trigger = useRef<HTMLButtonElement>(null);
  const onAcknowledged = ({ message: text }: TableAcknowledgement) => message.success(text);
  // The sample acknowledges at once; a real page awaits its write before acknowledging.
  function confirm(action: "resetSignIn" | "signOut" | "disable") {
    trigger.current?.focus();
    void NiceModal.show(SampleConfirmDialog, {
      title: t(`templatesDemo.detail.confirm.${action}Title`, { name }),
      description: t(`templatesDemo.detail.confirm.${action}Description`, { name }),
      tone: action === "resetSignIn" ? "neutral" : "destructive",
      confirmLabel: t(`templatesDemo.detail.actions.${action}`),
      onConfirm: (acknowledge) => {
        if (action === "disable") {
          onDisabledChange(true);
        }
        acknowledge({ message: t(`templatesDemo.detail.confirm.${action}Done`, { name }) });
        return Promise.resolve();
      },
      onAcknowledged,
      returnFocus: () => trigger.current,
    });
  }
  return (
    <>
      <Button
        type="button"
        variant="outline"
        onClick={() => message.info(t("templatesDemo.detail.editNote"))}
      >
        <RiPencilLine aria-hidden="true" />
        {t("templatesDemo.detail.edit")}
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger
          ref={trigger}
          aria-label={t("templatesDemo.detail.more")}
          render={<Button type="button" variant="outline" size="icon" />}
        >
          <RiMoreLine aria-hidden="true" />
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="end"
          // A confirmation opened from the menu owns focus while the menu finishes closing.
          finalFocus={() => !document.querySelector('[role="alertdialog"][data-open]')}
          className="min-w-46"
        >
          <DropdownMenuItem className={MENU_ITEM} onClick={() => confirm("resetSignIn")}>
            <RiLockUnlockLine aria-hidden="true" />
            {t("templatesDemo.detail.actions.resetSignIn")}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            variant="destructive"
            className={MENU_ITEM}
            onClick={() => confirm("signOut")}
          >
            <RiLogoutBoxRLine aria-hidden="true" />
            {t("templatesDemo.detail.actions.signOut")}
          </DropdownMenuItem>
          {isDisabled ? (
            <DropdownMenuItem
              className={MENU_ITEM}
              onClick={() => {
                onDisabledChange(false);
                message.success(t("templatesDemo.detail.confirm.enableDone", { name }));
              }}
            >
              <RiUserFollowLine aria-hidden="true" />
              {t("templatesDemo.detail.actions.enable")}
            </DropdownMenuItem>
          ) : (
            <DropdownMenuItem
              variant="destructive"
              className={MENU_ITEM}
              onClick={() => confirm("disable")}
            >
              <RiUserForbidLine aria-hidden="true" />
              {t("templatesDemo.detail.actions.disable")}
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  );
}
