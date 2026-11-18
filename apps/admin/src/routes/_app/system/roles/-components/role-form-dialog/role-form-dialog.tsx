import { Collapsible } from "@base-ui/react/collapsible";
import { RiArrowDownSLine } from "@remixicon/react";
import { revalidateLogic, useSelector } from "@tanstack/react-form";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { z } from "zod";

import { useTenonDialogForm } from "#/components/tenon/tenon-dialog-form/hooks/use-tenon-dialog-form.ts";
import { TenonDialogForm } from "#/components/tenon/tenon-dialog-form/tenon-dialog-form.tsx";
import type { TableDialogProps } from "#/components/tenon/tenon-table/hooks/use-table-actions.tsx";
import { Button } from "#/components/ui/button.tsx";
import { useLocalizedText } from "#/hooks/use-localized-text.ts";
import { useCreateRole } from "#/lib/apis/role/create-role.api.ts";
import { useUpdateRole } from "#/lib/apis/role/update-role.api.ts";
import { RoleNameFeedback } from "#/routes/_app/system/roles/-components/role-name-feedback/role-name-feedback.tsx";
import type { Role } from "@tenon/contracts";
import { createRoleInputSchema, updateRoleInputSchema } from "@tenon/contracts/schemas";
import { TENON_ERRORS, TenonRemoteException } from "@tenon/exceptions";

import { PermissionFields } from "./components/permission-fields/permission-fields.tsx";

const formSchema = createRoleInputSchema.extend({
  name: createRoleInputSchema.shape.name.extend({
    "zh-CN": z
      .string()
      .trim()
      .pipe(z.union([createRoleInputSchema.shape.name.shape["zh-CN"].unwrap(), z.literal("")])),
  }),
});
const BASIC_FIELDS = ["key", "name.en", "name.zh-CN"] as const;
// Key collisions land on the key; a name collision lands on the name in the language it names.
const ROLE_ERROR_FIELDS = {
  ROLE_KEY_TAKEN: "key",
  ROLE_KEY_BELONGS_TO_DELETED_ROLE: "key",
  ROLE_NAME_TAKEN: getCollidingNameField,
  ROLE_NAME_BELONGS_TO_DELETED_ROLE: getCollidingNameField,
} as const;
type DeletedRole = {
  roleId: string;
  keyword: string;
  field: (typeof BASIC_FIELDS)[number];
};
type RoleFormDialogProps = TableDialogProps<{
  role?: Role;
  onViewDeleted: (keyword: string, roleId: string) => void;
}>;

// Key identity stays fixed after creation; optional Chinese text clears through the update schema.
// The dialog body is the one scroller: Basics collapse in place, and the permission editor's search
// and module rail stick inside it.
export function RoleFormDialog({
  role,
  onViewDeleted,
  onAcknowledged,
  returnFocus,
}: RoleFormDialogProps) {
  const localize = useLocalizedText();
  const { t } = useTranslation(["role", "common"]);
  const create = useCreateRole();
  const update = useUpdateRole();
  const [isBasicsOpen, setIsBasicsOpen] = useState(role === undefined);
  const [deleted, setDeleted] = useState<DeletedRole>();
  const form = useTenonDialogForm({
    defaultValues: {
      key: role?.key ?? "",
      name: { en: role?.name.en ?? "", "zh-CN": role?.name["zh-CN"] ?? "" },
      permissions: role?.permissions ?? [],
    },
    validationLogic: revalidateLogic(),
    validators: { onDynamic: formSchema },
    errorFields: ROLE_ERROR_FIELDS,
    listeners: {
      // Editing the value a deleted role holds retires the link to it, as it retires the error.
      onChange: ({ fieldApi }) => {
        setDeleted((previous) => (previous?.field === fieldApi.name ? undefined : previous));
      },
    },
    // Every attempt retires the previous error, so the link it explains goes with it. Invalid
    // basics open their collapsed panel before the shell focuses the first one.
    onSubmitInvalid: ({ formApi }) => {
      setDeleted(undefined);
      if (BASIC_FIELDS.some((name) => (formApi.getFieldMeta(name)?.errors.length ?? 0) > 0)) {
        setIsBasicsOpen(true);
      }
    },
    onSubmit: async ({ value: rawValue, idempotencyKey }) => {
      setDeleted(undefined);
      // Submission passes raw values; compare normalized translations rather than dirty flags.
      const value = formSchema.parse(rawValue);
      const name = {
        en: value.name.en,
        ...(value.name["zh-CN"] ? { "zh-CN": value.name["zh-CN"] } : {}),
      };
      try {
        const result = role
          ? await update.mutateAsync(
              updateRoleInputSchema.parse({
                roleId: role.id,
                name: {
                  ...(name.en !== role.name.en.trim() ? { en: name.en } : {}),
                  ...(name["zh-CN"] !== role.name["zh-CN"]?.trim()
                    ? { "zh-CN": name["zh-CN"] ?? null }
                    : {}),
                },
                permissions: value.permissions,
                version: role.version,
              }),
              idempotencyKey,
            )
          : await create.mutateAsync(
              createRoleInputSchema.parse({ key: value.key, name, permissions: value.permissions }),
              idempotencyKey,
            );
        onAcknowledged?.({
          rowId: result.roleId,
          message: <RoleNameFeedback kind={role ? "update" : "create"} name={name} />,
        });
      } catch (error) {
        if (error instanceof TenonRemoteException) {
          // Server issues live in the form's feedback rather than native field metadata, so the
          // failure's code opens the panel here, before the shell focuses the field.
          if (landsOnBasics(error)) {
            setIsBasicsOpen(true);
          }
          if (error.code === TENON_ERRORS.ROLE_KEY_BELONGS_TO_DELETED_ROLE.code) {
            const data = TENON_ERRORS.ROLE_KEY_BELONGS_TO_DELETED_ROLE.data.safeParse(error.data);
            if (data.success) {
              setDeleted({ roleId: data.data.roleId, keyword: value.key, field: "key" });
            }
          }
          if (error.code === TENON_ERRORS.ROLE_NAME_BELONGS_TO_DELETED_ROLE.code) {
            const data = TENON_ERRORS.ROLE_NAME_BELONGS_TO_DELETED_ROLE.data.safeParse(error.data);
            if (data.success) {
              const { roleId, locale } = data.data;
              setDeleted({ roleId, keyword: value.name[locale], field: `name.${locale}` });
            }
          }
        }
        throw error;
      }
    },
  });
  // An edit whose trimmed names and permission set match the role has nothing to save. Raw values
  // are compared, since the schema throws on an invalid draft; absent and blank Chinese match.
  const isUnchanged = useSelector(form.store, ({ values }) => {
    if (role === undefined) {
      return false;
    }
    const currentPermissions = new Set(role.permissions);
    return (
      values.name.en.trim() === role.name.en.trim() &&
      values.name["zh-CN"].trim() === (role.name["zh-CN"] ?? "").trim() &&
      values.permissions.length === currentPermissions.size &&
      values.permissions.every((permission) => currentPermissions.has(permission))
    );
  });
  // The reset leaves no draft for the close to ask about, so the link closes without a prompt.
  async function viewDeleted(target: DeletedRole, requestClose: () => Promise<boolean>) {
    form.reset();
    if (await requestClose()) {
      onViewDeleted(target.keyword, target.roleId);
    }
  }
  return (
    <TenonDialogForm
      form={form}
      // Phones keep the editor's actions side by side, under the link when it shows.
      className="h-[min(780px,calc(100dvh-2rem))] **:data-[slot=dialog-footer]:flex-row **:data-[slot=dialog-footer]:flex-wrap md:max-w-5xl [&_[data-slot=dialog-footer]>button]:flex-1 sm:[&_[data-slot=dialog-footer]>button]:flex-none [&_button]:motion-reduce:transition-none"
      formConfig={{ layout: "vertical" }}
      title={role ? t("dialog.editTitle", { name: localize(role.name) }) : t("dialog.createTitle")}
      description={
        role
          ? t("dialog.editDescription", { count: role.memberCount })
          : t("dialog.createDescription")
      }
      submitLabel={t("dialog.save")}
      submitDisabled={isUnchanged}
      finalFocus={returnFocus}
      renderActions={({ cancel, submit, requestClose, pending }) => (
        <>
          {deleted && (
            // The link leads the footer; phones give it its own row above the actions.
            <div className="basis-full sm:mr-auto sm:basis-auto">
              <Button
                type="button"
                variant="link"
                className="w-full sm:w-auto"
                disabled={pending}
                onClick={() => void viewDeleted(deleted, requestClose)}
              >
                {t("labels.viewRestore")}
              </Button>
            </div>
          )}
          {cancel}
          {submit}
        </>
      )}
    >
      {/* The panel stays mounted while collapsed, so its fields stay registered. */}
      <Collapsible.Root
        open={isBasicsOpen}
        onOpenChange={setIsBasicsOpen}
        className="rounded-lg border"
      >
        <Collapsible.Trigger
          render={
            <Button
              type="button"
              variant="ghost"
              className="h-10 w-full justify-between px-3 pointer-coarse:min-h-tn-touch-fluid"
            />
          }
          aria-label={t("permissionEditor.basics")}
        >
          <span className="flex min-w-0 items-center gap-3">
            <span>{t("permissionEditor.basics")}</span>
            <span className="truncate text-xs font-normal text-muted-foreground">
              {role?.key ?? t("permissionEditor.basicsSummary")}
            </span>
          </span>
          <RiArrowDownSLine
            aria-hidden="true"
            className={
              isBasicsOpen
                ? "rotate-180 transition-transform duration-(--tn-duration-disclosure) motion-reduce:transition-none"
                : "transition-transform duration-(--tn-duration-disclosure) motion-reduce:transition-none"
            }
          />
        </Collapsible.Trigger>
        <Collapsible.Panel keepMounted>
          <div className="grid gap-3 border-t p-3 md:grid-cols-3">
            <form.Input
              name="key"
              label={t("fields.key")}
              required
              readOnly={role !== undefined}
              autoComplete="off"
            />
            <form.Input name="name.en" label={t("fields.nameEn")} required autoComplete="off" />
            <form.Input name="name.zh-CN" label={t("fields.nameZh")} autoComplete="off" />
          </div>
        </Collapsible.Panel>
      </Collapsible.Root>
      <form.Item name="permissions" label={t("fields.permissions")}>
        {({ field, controlProps }) => (
          <PermissionFields
            {...controlProps}
            value={field.state.value}
            onChange={field.handleChange}
          />
        )}
      </form.Item>
    </TenonDialogForm>
  );
}

// A name collision's data names the language whose name collided.
function getCollidingNameField(error: TenonRemoteException) {
  const data = z
    .union([TENON_ERRORS.ROLE_NAME_TAKEN.data, TENON_ERRORS.ROLE_NAME_BELONGS_TO_DELETED_ROLE.data])
    .safeParse(error.data);
  if (!data.success) {
    return undefined;
  }
  return data.data.locale === "en" ? "name.en" : "name.zh-CN";
}

// Whether a rejected save lands on a basic field: a collision the error fields bind, or a
// validation issue under the key or a name.
function landsOnBasics(error: TenonRemoteException) {
  if (error.code !== TENON_ERRORS.BAD_REQUEST.code) {
    return Object.hasOwn(ROLE_ERROR_FIELDS, error.code);
  }
  const data = TENON_ERRORS.BAD_REQUEST.data.safeParse(error.data);
  return (
    data.success && data.data.issues.some(({ path }) => path[0] === "key" || path[0] === "name")
  );
}
