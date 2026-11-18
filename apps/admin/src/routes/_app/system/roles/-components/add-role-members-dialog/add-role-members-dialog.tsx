import { revalidateLogic } from "@tanstack/react-form";
import { getRouteApi } from "@tanstack/react-router";
import { useId, useState } from "react";
import { Trans, useTranslation } from "react-i18next";

import { FormMessage } from "#/components/form/form-message/form-message.tsx";
import { FormPresentation } from "#/components/form/form-presentation/form-presentation.tsx";
import { useTenonDialogForm } from "#/components/tenon/tenon-dialog-form/hooks/use-tenon-dialog-form.ts";
import { TenonDialogForm } from "#/components/tenon/tenon-dialog-form/tenon-dialog-form.tsx";
import type { TableDialogProps } from "#/components/tenon/tenon-table/hooks/use-table-actions.tsx";
import { useTableSearch } from "#/components/tenon/tenon-table/hooks/use-table-search.ts";
import { Button } from "#/components/ui/button.tsx";
import { Checkbox } from "#/components/ui/checkbox.tsx";
import { Input } from "#/components/ui/input.tsx";
import { useLocalizedText } from "#/hooks/use-localized-text.ts";
import { usePausedReadMessage } from "#/hooks/use-paused-read-message.ts";
import { useAddRoleMembers } from "#/lib/apis/role/add-role-members.api.ts";
import { getErrorMessage } from "#/lib/utils/error-message.util.ts";
import { userTableConfig } from "#/routes/_app/-instances/user-table-config.instance.ts";
import { getUserOperationRejection, KEYWORD_MAX_LENGTH } from "@tenon/contracts";
import type { Role, User } from "@tenon/contracts";
import { addRoleMembersInputSchema } from "@tenon/contracts/schemas";

// Exclusions filter only this candidate page; server navigation still reaches later eligible users.
// A candidate is a user whose roles the server would let this actor set.
// Selections persist across pages, and the bounded list hands the wheel to the body at its ends.
export function AddRoleMembersDialog({
  role,
  onAcknowledged,
  returnFocus,
}: TableDialogProps<{ role: Role }>) {
  const pickerId = useId();
  const localize = useLocalizedText();
  const { t } = useTranslation(["role", "common"]);
  const { me } = getRouteApi("/_app").useRouteContext();
  const [known, setKnown] = useState(() => new Map<string, User>());
  const table = useTableSearch(userTableConfig, { syncToUrl: false });
  const { query } = table;
  const mutation = useAddRoleMembers();
  const form = useTenonDialogForm({
    defaultValues: { roleId: role.id, userIds: Array<string>() },
    validationLogic: revalidateLogic(),
    validators: { onDynamic: addRoleMembersInputSchema },
    onSubmit: async ({ value, idempotencyKey }) => {
      try {
        const result = await mutation.mutateAsync(value, idempotencyKey);
        onAcknowledged?.({
          rowId: result.roleId,
          message: <Trans ns="role" i18nKey="feedback.addMembers" />,
        });
      } catch (error) {
        // A rejected add can mean candidates changed, so the page reads again.
        void query.refetch();
        throw error;
      }
    },
  });
  const candidates = (query.data?.items ?? []).filter(
    (user) =>
      getUserOperationRejection(user, me.id, "setRoles") === null &&
      !user.roles.some((summary) => summary.id === role.id),
  );
  const pagination = query.data?.pagination;
  const pausedMessage = usePausedReadMessage(
    query.isPaused,
    query.isPlaceholderData && candidates.length > 0,
  );
  return (
    <TenonDialogForm
      form={form}
      title={t("dialog.addTitle", { name: localize(role.name) })}
      description={t("dialog.addDescription")}
      submitLabel={t("actions.addMembers")}
      formConfig={{ layout: "vertical" }}
      finalFocus={returnFocus}
    >
      <FormPresentation profile={{ layout: "inline" }} className="contents">
        {/* The field keeps the typed text; list state holds the trimmed keyword and resets the page. */}
        <Input
          aria-label={t("labels.searchUsers")}
          placeholder={t("labels.searchUsers")}
          maxLength={KEYWORD_MAX_LENGTH}
          onChange={(event) => void table.setSearch({ q: event.target.value })}
        />
      </FormPresentation>
      <FormMessage
        tone="error"
        error={query.isPaused ? undefined : query.error}
        message={
          !query.isPaused && query.error ? getErrorMessage(query.error, t, "read") : undefined
        }
      />
      {query.isError && !query.isPaused && (
        <Button
          data-form-action=""
          type="button"
          variant="outline"
          onClick={() => void query.refetch()}
        >
          {t("labels.retry")}
        </Button>
      )}
      <form.Item name="userIds" label={t("actions.members")} required>
        {({ field, controlProps }) => (
          // The picker keeps its own choice labels, so its row names a group that takes a failed
          // submit's focus.
          <div
            id={controlProps.id}
            role="group"
            data-form-composite=""
            data-form-invalid={controlProps["aria-invalid"]}
            tabIndex={-1}
            aria-labelledby={controlProps["aria-labelledby"]}
            aria-describedby={controlProps["aria-describedby"]}
            className="grid gap-3"
          >
            <div className="flex flex-wrap gap-2">
              <span className="text-sm text-muted-foreground">
                {t("labels.selected", { count: field.state.value.length })}
              </span>
              {field.state.value.map((id) => (
                <Button
                  data-form-action=""
                  key={id}
                  type="button"
                  size="sm"
                  variant="outline"
                  aria-label={t("labels.removeSelection", { name: known.get(id)?.name ?? id })}
                  onClick={() =>
                    field.handleChange(field.state.value.filter((selected) => selected !== id))
                  }
                >
                  {known.get(id)?.name ?? id} ×
                </Button>
              ))}
            </div>
            {pausedMessage && <p className="p-3 text-sm text-muted-foreground">{pausedMessage}</p>}
            <div
              className="max-h-56 overflow-y-auto rounded-lg border"
              aria-busy={query.isFetching}
            >
              {candidates.map((user) => (
                <label
                  htmlFor={`${pickerId}-${user.id}`}
                  key={user.id}
                  className="flex min-h-10 items-center gap-3 border-b p-3 last:border-0 pointer-coarse:min-h-11"
                >
                  <Checkbox
                    id={`${pickerId}-${user.id}`}
                    aria-label={user.name}
                    checked={field.state.value.includes(user.id)}
                    disabled={
                      !field.state.value.includes(user.id) && field.state.value.length >= 100
                    }
                    onCheckedChange={(checked) => {
                      if (checked) {
                        setKnown((previous) => new Map(previous).set(user.id, user));
                      }
                      field.handleChange(
                        checked
                          ? [...field.state.value, user.id]
                          : field.state.value.filter((id) => id !== user.id),
                      );
                    }}
                  />
                  <span className="min-w-0">
                    <span className="block truncate">{user.name}</span>
                    <span className="block truncate text-xs text-muted-foreground">
                      {user.email}
                    </span>
                  </span>
                </label>
              ))}
              {!query.isPaused &&
                !query.isFetching &&
                candidates.length === 0 &&
                !query.isError && (
                  <p className="p-3 text-muted-foreground">{t("labels.noCandidates")}</p>
                )}
              {query.isPending && !query.isPaused && (
                <p className="p-3 text-sm text-muted-foreground">{t("labels.loading")}</p>
              )}
            </div>
          </div>
        )}
      </form.Item>
      {pagination && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs text-muted-foreground">
            {t("labels.page", {
              page: pagination.page,
              pages: Math.max(1, pagination.pageCount),
            })}
          </span>
          <Button
            data-form-action=""
            type="button"
            variant="outline"
            disabled={!pagination.hasPreviousPage}
            onClick={() => void table.setSearch({ page: Math.max(1, table.input.page - 1) })}
          >
            {t("labels.previous")}
          </Button>
          <Button
            data-form-action=""
            type="button"
            variant="outline"
            disabled={!pagination.hasNextPage}
            onClick={() => void table.setSearch({ page: table.input.page + 1 })}
          >
            {t("labels.next")}
          </Button>
        </div>
      )}
    </TenonDialogForm>
  );
}
