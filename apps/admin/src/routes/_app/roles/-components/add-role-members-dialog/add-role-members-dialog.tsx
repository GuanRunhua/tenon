import NiceModal from "@ebay/nice-modal-react";
import { revalidateLogic, useForm } from "@tanstack/react-form";
import { useId, useState } from "react";
import { Trans, useTranslation } from "react-i18next";

import { FormField } from "#/components/form/form-field/form-field.tsx";
import { FormMessage } from "#/components/form/form-message/form-message.tsx";
import { FormPresentation } from "#/components/form/form-presentation/form-presentation.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Checkbox } from "#/components/ui/checkbox.tsx";
import { Input } from "#/components/ui/input.tsx";
import { useLocalizedText } from "#/hooks/use-localized-text.ts";
import { useAddRoleMembers } from "#/lib/apis/role/add-role-members.api.ts";
import { useGetUserList } from "#/lib/apis/user/get-user-list.api.ts";
import { getErrorMessage, getFieldErrorMessage } from "#/lib/utils/error-message.util.ts";
import { FormDialog } from "#/routes/_app/-components/form-dialog/form-dialog.tsx";
import type { TableDialogProps } from "#/routes/_app/-hooks/use-table-actions.ts";
import type { Role, User } from "@tenon/contracts";
import { USER_STATUS, addRoleMembersInputSchema } from "@tenon/contracts/schemas";
// Exclusions filter only this candidate page; server navigation still reaches later eligible users.
export const AddRoleMembersDialog = NiceModal.create(
  ({ role, ...dialog }: TableDialogProps<{ role: Role }>) => {
    const pickerId = useId();
    const localize = useLocalizedText();
    const { t } = useTranslation(["role", "common"]);
    const [page, setPage] = useState(1);
    const [keyword, setKeyword] = useState("");
    const [known, setKnown] = useState(() => new Map<string, User>());
    const query = useGetUserList({ page, pageSize: 20, q: keyword || undefined });
    const mutation = useAddRoleMembers();
    const form = useForm({
      defaultValues: { roleId: role.id, userIds: Array<string>() },
      validationLogic: revalidateLogic(),
      validators: { onDynamic: addRoleMembersInputSchema },
    });
    // Preserve server paging even when every candidate in this page is excluded.
    if (
      query.isSuccess &&
      !query.isPlaceholderData &&
      !query.isFetching &&
      query.data &&
      query.data.pagination.page !== page
    ) {
      setPage(query.data.pagination.page);
    }
    const candidates = (query.data?.items ?? []).filter(
      (user) =>
        !user.isSuperAdmin &&
        user.status !== USER_STATUS.DELETED &&
        !user.roles.some((summary) => summary.id === role.id),
    );
    const pagination = query.data?.pagination;
    return (
      <FormDialog
        {...dialog}
        form={form}
        title={t("dialog.addTitle", {
          name: localize(role.name),
        })}
        description={t("dialog.addDescription")}
        submitLabel={t("actions.addMembers")}
        onSubmit={async (value, acknowledge) => {
          try {
            const result = await mutation.mutateAsync(value);
            acknowledge({
              rowId: result.roleId,
              message: <Trans ns="role" i18nKey="feedback.addMembers" />,
            });
          } catch (error) {
            void query.refetch();
            throw error;
          }
        }}
      >
        <FormPresentation profile={{ layout: "inline" }} className="contents">
          <Input
            className="h-10 pointer-coarse:h-11"
            aria-label={t("labels.searchUsers")}
            placeholder={t("labels.searchUsers")}
            value={keyword}
            onChange={(event) => {
              setKeyword(event.target.value);
              setPage(1);
            }}
          />
        </FormPresentation>
        <FormMessage
          tone="error"
          error={query.error}
          message={query.error ? getErrorMessage(query.error, t, "read") : undefined}
        />
        {query.isError && (
          <Button
            data-form-action=""
            className="h-10 pointer-coarse:h-11"
            type="button"
            variant="outline"
            onClick={() => void query.refetch()}
          >
            {t("labels.retry")}
          </Button>
        )}
        <form.Field name="userIds">
          {(field) => (
            <FormField
              label={t("actions.members")}
              required
              isGroup
              error={
                field.state.meta.errors.length > 0
                  ? getFieldErrorMessage(field.state.meta.errors, t)
                  : undefined
              }
              invalid={field.state.meta.errors.length > 0}
            >
              <div className="flex flex-wrap gap-2">
                <span className="text-sm text-muted-foreground">
                  {t("labels.selected", { count: field.state.value.length })}
                </span>
                {field.state.value.map((id) => (
                  <Button
                    data-form-action=""
                    className="h-10 pointer-coarse:h-11"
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
                {!query.isFetching && candidates.length === 0 && !query.isError && (
                  <p className="p-3 text-muted-foreground">{t("labels.noCandidates")}</p>
                )}
                {query.isPending && <p className="p-3">{t("labels.loading")}</p>}
              </div>
            </FormField>
          )}
        </form.Field>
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
              className="h-10 pointer-coarse:h-11"
              type="button"
              variant="outline"
              disabled={!pagination.hasPreviousPage}
              onClick={() => setPage(Math.max(1, page - 1))}
            >
              {t("labels.previous")}
            </Button>
            <Button
              data-form-action=""
              className="h-10 pointer-coarse:h-11"
              type="button"
              variant="outline"
              disabled={!pagination.hasNextPage}
              onClick={() => setPage(page + 1)}
            >
              {t("labels.next")}
            </Button>
          </div>
        )}
      </FormDialog>
    );
  },
);
