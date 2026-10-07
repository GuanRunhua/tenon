import { RiUserLine, RiUserAddLine } from "@remixicon/react";
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { FormMessage } from "#/components/form/form-message/form-message.tsx";
import { PageHeader } from "#/components/layout/page-header/page-header.tsx";
import { Button } from "#/components/ui/button.tsx";
import { toast } from "#/components/ui/toast.tsx";
import { useEnableUser } from "#/lib/apis/user/enable-user.api.ts";
import { useGetUserList } from "#/lib/apis/user/get-user-list.api.ts";
import { useRestoreUser } from "#/lib/apis/user/restore-user.api.ts";
import { isUnconfirmedWrite } from "#/lib/utils/error-message.util.ts";
import { useTableSearch } from "#/routes/_app/-hooks/use-table-search.ts";
import { createListSearchSchema } from "#/routes/_app/-utils/list-search.util.ts";
import { requirePermission } from "#/routes/_app/-utils/require-permission.util.ts";
import { userListDefinition } from "@tenon/contracts";
import type { User, UserOperation } from "@tenon/contracts";
import { TenonCommunicationException } from "@tenon/exceptions";

import { ConfirmUserAction } from "./-components/confirm-user-action/confirm-user-action.tsx";
import { UserFeedback } from "./-components/user-feedback/user-feedback.tsx";
import { UserFormDialog } from "./-components/user-form-dialog/user-form-dialog.tsx";
import { UserTable } from "./-components/user-table/user-table.tsx";
type UserDialog =
  | { kind: "create" }
  | { kind: "rename"; user: User }
  | { kind: "reset"; user: User }
  | { kind: "disable"; user: User }
  | { kind: "delete"; user: User };

const userListSearchSchema = createListSearchSchema(userListDefinition);
export const Route = createFileRoute("/_app/users/")({
  validateSearch: userListSearchSchema,
  beforeLoad: ({ context }) => requirePermission(context, "user.read"),
  staticData: {
    title: "navigation.users",
    ns: ["user"],
    nav: { icon: RiUserLine, group: "system", order: 0, permission: "user.read" },
  },
  component: UsersPage,
});

// Router-owned list state makes refresh, sharing and history use the same declared query semantics.
function UsersPage() {
  const { t } = useTranslation(["user", "common"]);
  const { ability } = Route.useRouteContext();
  const [dialog, setDialog] = useState<UserDialog>();
  const [busyId, setBusyId] = useState<string>();
  const [writeFailure, setWriteFailure] = useState<{ error: unknown }>();
  const [flashId, setFlashId] = useState<string>();
  const [pendingFlashId, setPendingFlashId] = useState<string>();
  const tableRef = useRef<HTMLDivElement>(null);
  const createButton = useRef<HTMLButtonElement>(null);
  const inFlight = useRef(false);
  const flashFrame = useRef<number | undefined>(undefined);
  const enable = useEnableUser();
  const restore = useRestoreUser();
  const table = useTableSearch(userListDefinition);
  const query = useGetUserList(table.input);
  const isWriteBlocked = Boolean(busyId || writeFailure);
  useEffect(() => {
    if (!flashId) {
      return;
    }
    const timer = setTimeout(() => setFlashId(undefined), 1200);
    return () => clearTimeout(timer);
  }, [flashId]);
  useEffect(
    () => () => {
      if (flashFrame.current !== undefined) {
        cancelAnimationFrame(flashFrame.current);
      }
    },
    [],
  );
  // The completed deleted-view read makes its target visible; commit this local presentation once.
  if (
    pendingFlashId &&
    query.isSuccess &&
    !query.isPlaceholderData &&
    query.data?.items.some((user) => user.id === pendingFlashId)
  ) {
    setFlashId(pendingFlashId);
    setPendingFlashId(undefined);
  }

  // Resolve focus after refetch: the original row can leave the view or be replaced in the DOM.
  function getFocusTarget(userId?: string) {
    return userId
      ? (document.getElementById(`user-actions-${userId}`) ?? tableRef.current)
      : (createButton.current ?? tableRef.current);
  }
  function focusUser(userId?: string) {
    requestAnimationFrame(() => getFocusTarget(userId)?.focus({ preventScroll: true }));
  }
  // Parent removal unmounts the popup; restore focus after its controls leave the document.
  function closeDialog() {
    setDialog(undefined);
    focusUser(dialog && dialog.kind !== "create" ? dialog.user.id : undefined);
  }
  // Restart the brief CSS flash even when two consecutive results concern the same visible row.
  function acknowledge(operation: UserOperation | "create", userId: string, name: string) {
    setFlashId(undefined);
    if (flashFrame.current !== undefined) {
      cancelAnimationFrame(flashFrame.current);
    }
    flashFrame.current = requestAnimationFrame(() => {
      flashFrame.current = undefined;
      setFlashId(userId);
    });
    toast.add({
      type: "success",
      description: <UserFeedback operation={operation} name={name} />,
      timeout: 4000,
    });
  }
  // One immediate write at a time prevents repeated row actions before React paints their busy state.
  async function runImmediate(operation: "enable" | "restore", user: User) {
    if (inFlight.current || writeFailure) {
      return;
    }
    inFlight.current = true;
    setBusyId(user.id);
    try {
      await (operation === "enable" ? enable : restore).mutateAsync({ userId: user.id }, (output) =>
        acknowledge(operation, output.userId, user.name),
      );
    } catch (error) {
      if (!(error instanceof TenonCommunicationException && error.reason === "cancelled")) {
        if (isUnconfirmedWrite(error)) {
          setWriteFailure({ error });
        }
        toast.add({
          type: "error",
          description: <UserFeedback operation={operation} name={user.name} error={error} />,
          timeout: isUnconfirmedWrite(error) ? 0 : 8000,
        });
      }
    } finally {
      inFlight.current = false;
      setBusyId(undefined);
      focusUser(user.id);
    }
  }
  // A state check is the only recovery for an unconfirmed write; it never sends that write again.
  async function refreshList() {
    const result = await query.refetch();
    if (result.isSuccess) {
      setWriteFailure(undefined);
    }
  }
  function selectAction(operation: UserOperation, user: User) {
    if (isWriteBlocked) {
      return;
    }
    switch (operation) {
      case "update":
        setDialog({ kind: "rename", user });
        break;
      case "resetPassword":
        setDialog({ kind: "reset", user });
        break;
      case "disable":
      case "delete":
        setDialog({ kind: operation, user });
        break;
      case "enable":
      case "restore":
        void runImmediate(operation, user);
        break;
    }
  }
  // This explicit recovery link replaces filters with the deleted account's email and pushes history.
  function viewDeleted(email: string, userId: string) {
    setDialog(undefined);
    setPendingFlashId(userId);
    void table.replaceSearch({ status: "deleted", q: email });
  }

  return (
    <>
      <PageHeader
        title={t("page.title")}
        description={t("page.description")}
        actions={
          ability.can("create", "user") ? (
            <Button
              ref={createButton}
              id="user-create"
              type="button"
              className="h-10 focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:h-11"
              disabled={isWriteBlocked}
              onClick={() => setDialog({ kind: "create" })}
            >
              <RiUserAddLine aria-hidden="true" />
              {t("actions.create")}
            </Button>
          ) : undefined
        }
      />
      {writeFailure && (
        <FormMessage
          tone="error"
          error={writeFailure.error}
          recovery={
            <Button
              type="button"
              variant="link"
              className="mt-2 h-10 px-0 pointer-coarse:h-11"
              onClick={() => void refreshList()}
            >
              {t("common:actions.refreshList")}
            </Button>
          }
        />
      )}
      <UserTable
        table={table}
        query={query}
        onAction={selectAction}
        tableRef={tableRef}
        isWriteBlocked={isWriteBlocked}
        flashId={flashId}
        busyId={busyId}
      />
      {dialog && (dialog.kind === "disable" || dialog.kind === "delete") && (
        <ConfirmUserAction
          operation={dialog.kind}
          user={dialog.user}
          onClose={closeDialog}
          onAcknowledged={acknowledge}
          onRefresh={() => void refreshList()}
          finalFocus={() => getFocusTarget(dialog.user.id)}
        />
      )}
      {dialog && dialog.kind !== "disable" && dialog.kind !== "delete" && (
        <UserFormDialog
          kind={dialog.kind}
          user={dialog.kind === "create" ? undefined : dialog.user}
          onClose={closeDialog}
          onAcknowledged={acknowledge}
          onViewDeleted={viewDeleted}
          onRefresh={() => void refreshList()}
          finalFocus={() => getFocusTarget(dialog.kind === "create" ? undefined : dialog.user.id)}
        />
      )}
    </>
  );
}
