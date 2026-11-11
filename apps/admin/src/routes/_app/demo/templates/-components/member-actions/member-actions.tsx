import NiceModal from "@ebay/nice-modal-react";
import {
  RiLockUnlockLine,
  RiLogoutBoxRLine,
  RiPencilLine,
  RiUserFollowLine,
  RiUserForbidLine,
} from "@remixicon/react";
import { useRef } from "react";
import { useTranslation } from "react-i18next";

import type { TableAcknowledgement } from "#/components/tenon/tenon-table/hooks/use-table-actions.tsx";
import { Button } from "#/components/ui/button.tsx";
import { message } from "#/lib/instances/message.instance.ts";
import { ActionsMenu } from "#/routes/_app/-components/actions-menu/actions-menu.tsx";
import { ConfirmDialog } from "#/routes/_app/-components/confirm-dialog/confirm-dialog.tsx";

// The shared management confirmation, opened as a NiceModal like the Users dialogs.
const SampleConfirmDialog = NiceModal.create(ConfirmDialog);

type MemberActionsProps = {
  name: string;
  isDisabled: boolean;
  onDisabledChange: (isDisabled: boolean) => void;
};

// The detail header's actions: the primary Edit stays a button, and secondary and destructive
// operations sit in the shared More menu, grouped as the Users row actions are. Each confirms first.
export function MemberActions({ name, isDisabled, onDisabledChange }: MemberActionsProps) {
  const { t } = useTranslation(["demo"]);
  const trigger = useRef<HTMLButtonElement>(null);
  const onAcknowledged = ({ message: text }: TableAcknowledgement) => message.success(text);
  // The sample acknowledges at once; a real page awaits its write before acknowledging. The menu
  // has focused its trigger, where the confirmation returns focus.
  function confirm(action: "resetSignIn" | "signOut" | "disable") {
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
      <ActionsMenu
        label={t("templatesDemo.detail.more")}
        trigger={<Button ref={trigger} type="button" variant="outline" size="icon" />}
        items={[
          {
            key: "resetSignIn",
            group: "edit",
            label: t("templatesDemo.detail.actions.resetSignIn"),
            icon: RiLockUnlockLine,
            onSelect: () => confirm("resetSignIn"),
          },
          {
            key: "signOut",
            group: "state",
            label: t("templatesDemo.detail.actions.signOut"),
            icon: RiLogoutBoxRLine,
            tone: "destructive",
            onSelect: () => confirm("signOut"),
          },
          isDisabled
            ? {
                key: "enable",
                group: "state",
                label: t("templatesDemo.detail.actions.enable"),
                icon: RiUserFollowLine,
                onSelect: () => {
                  onDisabledChange(false);
                  message.success(t("templatesDemo.detail.confirm.enableDone", { name }));
                },
              }
            : {
                key: "disable",
                group: "state",
                label: t("templatesDemo.detail.actions.disable"),
                icon: RiUserForbidLine,
                tone: "destructive",
                onSelect: () => confirm("disable"),
              },
        ]}
      />
    </>
  );
}
