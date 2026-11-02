import { Collapsible } from "@base-ui/react/collapsible";
import { Field } from "@base-ui/react/field";
import NiceModal from "@ebay/nice-modal-react";
import { RiArrowDownSLine } from "@remixicon/react";
import { revalidateLogic, useForm, useSelector } from "@tanstack/react-form";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { z } from "zod";

import { FormField } from "#/components/form/form-field/form-field.tsx";
import type { TableDialogProps } from "#/components/tenon/tenon-table/hooks/use-table-actions.ts";
import { Button } from "#/components/ui/button.tsx";
import { Input } from "#/components/ui/input.tsx";
import { useLocalizedText } from "#/hooks/use-localized-text.ts";
import { useCreateRole } from "#/lib/apis/role/create-role.api.ts";
import { useUpdateRole } from "#/lib/apis/role/update-role.api.ts";
import { getErrorMessage, getFieldErrorMessage } from "#/lib/utils/error-message.util.ts";
import { FormDialog } from "#/routes/_app/-components/form-dialog/form-dialog.tsx";
import { RoleNameFeedback } from "#/routes/_app/roles/-components/role-name-feedback/role-name-feedback.tsx";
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
type RoleFormDialogProps = TableDialogProps<{
  role?: Role;
  onViewDeleted: (key: string, roleId: string) => void;
}>;
// Key identity stays fixed after creation; optional Chinese text clears through the update schema.
export const RoleFormDialog = NiceModal.create(
  ({ role, onViewDeleted, ...dialog }: RoleFormDialogProps) => {
    const modal = NiceModal.useModal();
    const localize = useLocalizedText();
    const { t } = useTranslation(["role", "common"]);
    const create = useCreateRole();
    const update = useUpdateRole();
    const [isBasicsOpen, setIsBasicsOpen] = useState(role === undefined);
    const basicInputs = useRef(new Map<string, HTMLInputElement>());
    const [collision, setCollision] = useState<{
      field: "name.en" | "name.zh-CN";
      error: TenonRemoteException;
    }>();
    const [deleted, setDeleted] = useState<{
      roleId: string;
      keyword: string;
      field: "key" | "name.en" | "name.zh-CN";
    }>();
    const isMounted = useRef(false);
    useEffect(() => {
      isMounted.current = true;
      return () => {
        isMounted.current = false;
      };
    }, []);
    const form = useForm({
      defaultValues: {
        key: role?.key ?? "",
        name: { en: role?.name.en ?? "", "zh-CN": role?.name["zh-CN"] ?? "" },
        permissions: role?.permissions ?? [],
      },
      validationLogic: revalidateLogic(),
      validators: { onDynamic: formSchema },
      listeners: {
        onChange: ({ fieldApi }) => {
          setCollision((previous) => (previous?.field === fieldApi.name ? undefined : previous));
          setDeleted((previous) => (previous?.field === fieldApi.name ? undefined : previous));
        },
      },
    });
    const invalidBasic = useSelector(form.store, (state) =>
      (["key", "name.en", "name.zh-CN"] as const).find(
        (name) => (state.fieldMeta[name]?.errors.length ?? 0) > 0,
      ),
    );
    const affectedBasic = collision?.field ?? invalidBasic;
    useEffect(() => {
      if (affectedBasic) {
        setIsBasicsOpen(true);
        let frame = 0;
        // The shell can still be validating; wait for its native fieldset lock before focusing.
        const focusAffectedBasic = () => {
          const input = basicInputs.current.get(affectedBasic);
          if (!input) {
            return;
          }
          if (input.matches(":disabled")) {
            frame = requestAnimationFrame(focusAffectedBasic);
            return;
          }
          input.focus();
          input.scrollIntoView?.({ block: "nearest" });
        };
        frame = requestAnimationFrame(focusAffectedBasic);
        return () => cancelAnimationFrame(frame);
      }
    }, [affectedBasic]);
    return (
      <FormDialog
        {...dialog}
        form={form}
        className="h-[min(780px,calc(100dvh-2rem))] gap-4 overflow-hidden md:max-w-5xl [&_[data-slot=dialog-footer]]:shrink-0 [&_[data-slot=dialog-footer]]:flex-row [&_[data-slot=dialog-footer]>button]:flex-1 sm:[&_[data-slot=dialog-footer]>button]:flex-none [&_button]:motion-reduce:transition-none [&>[data-slot=dialog-header]]:shrink-0"
        // A short viewport scrolls the body, keeping the permission list usable. The 4px inset keeps
        // focus rings from clipping where the preset gives the body no padding of its own.
        bodyClassName="flex min-h-0 flex-1 flex-col overflow-y-auto in-data-[dialog-body-padding=default]:-mx-1 in-data-[dialog-body-padding=default]:px-1"
        fieldsClassName="flex min-h-0 flex-1 flex-col gap-4"
        title={
          role
            ? t("dialog.editTitle", {
                name: localize(role.name),
              })
            : t("dialog.createTitle")
        }
        description={
          role
            ? t("dialog.editDescription", { count: role.memberCount })
            : t("dialog.createDescription")
        }
        submitLabel={t("dialog.save")}
        fieldErrors={{ ROLE_KEY_TAKEN: "key", ROLE_KEY_BELONGS_TO_DELETED_ROLE: "key" }}
        onSubmit={async (rawValue, acknowledge) => {
          // FormDialog submits raw values; compare normalized translations rather than dirty flags.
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
                  }),
                )
              : await create.mutateAsync(
                  createRoleInputSchema.parse({
                    key: value.key,
                    name,
                    permissions: value.permissions,
                  }),
                );
            acknowledge({
              rowId: result.roleId,
              message: <RoleNameFeedback kind={role ? "update" : "create"} name={name} />,
            });
          } catch (error) {
            if (!isMounted.current) {
              return;
            }
            if (error instanceof TenonRemoteException) {
              if (
                error.code === TENON_ERRORS.ROLE_NAME_TAKEN.code ||
                error.code === TENON_ERRORS.ROLE_NAME_BELONGS_TO_DELETED_ROLE.code
              ) {
                const data = z
                  .union([
                    TENON_ERRORS.ROLE_NAME_TAKEN.data,
                    TENON_ERRORS.ROLE_NAME_BELONGS_TO_DELETED_ROLE.data,
                  ])
                  .safeParse(error.data);
                if (data.success) {
                  const field = data.data.locale === "en" ? "name.en" : "name.zh-CN";
                  setCollision({ field, error });
                  if ("roleId" in data.data) {
                    setDeleted({
                      roleId: data.data.roleId,
                      field,
                      keyword: value.name[data.data.locale],
                    });
                  }
                  return;
                }
              }
              if (error.code === TENON_ERRORS.ROLE_KEY_BELONGS_TO_DELETED_ROLE.code) {
                const data = TENON_ERRORS.ROLE_KEY_BELONGS_TO_DELETED_ROLE.data.safeParse(
                  error.data,
                );
                if (data.success) {
                  setDeleted({ ...data.data, keyword: value.key, field: "key" });
                }
              }
            }
            throw error;
          }
        }}
      >
        <Collapsible.Root
          open={isBasicsOpen || affectedBasic !== undefined}
          onOpenChange={setIsBasicsOpen}
          className="shrink-0 rounded-lg border"
        >
          <Collapsible.Trigger
            render={
              <Button
                data-form-action=""
                type="button"
                variant="ghost"
                className="h-10 w-full justify-between px-3 pointer-coarse:h-11"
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
                isBasicsOpen || affectedBasic !== undefined
                  ? "rotate-180 transition-transform duration-150 motion-reduce:transition-none"
                  : "transition-transform duration-150 motion-reduce:transition-none"
              }
            />
          </Collapsible.Trigger>
          <Collapsible.Panel keepMounted className="max-h-40 overflow-y-auto sm:max-h-[28dvh]">
            <div className="grid gap-3 border-t p-3 md:grid-cols-3">
              {(
                [
                  { name: "key", label: "key" },
                  { name: "name.en", label: "nameEn" },
                  { name: "name.zh-CN", label: "nameZh" },
                ] as const
              ).map(({ name, label }) => (
                <form.Field key={name} name={name}>
                  {(field) => (
                    <FormField
                      label={t(`fields.${label}`)}
                      required={name !== "name.zh-CN"}
                      invalid={field.state.meta.errors.length > 0 || collision?.field === name}
                    >
                      <Input
                        required={name !== "name.zh-CN"}
                        ref={(element) => {
                          if (element) {
                            basicInputs.current.set(name, element);
                          } else {
                            basicInputs.current.delete(name);
                          }
                        }}
                        className="h-10 pointer-coarse:h-11"
                        autoComplete="off"
                        value={field.state.value}
                        readOnly={name === "key" && role !== undefined}
                        onChange={(event) => field.handleChange(event.target.value)}
                        onBlur={field.handleBlur}
                      />
                      {(field.state.meta.errors.length > 0 || collision?.field === name) && (
                        <Field.Error match className="text-sm text-destructive">
                          {collision?.field === name
                            ? getErrorMessage(collision.error, t)
                            : getFieldErrorMessage(field.state.meta.errors, t)}
                        </Field.Error>
                      )}
                    </FormField>
                  )}
                </form.Field>
              ))}
            </div>
          </Collapsible.Panel>
        </Collapsible.Root>
        <form.Field name="permissions">
          {(field) => (
            <FormField
              label={t("fields.permissions")}
              required={false}
              isGroup
              error={
                field.state.meta.errors.length > 0
                  ? getFieldErrorMessage(field.state.meta.errors, t)
                  : undefined
              }
              invalid={field.state.meta.errors.length > 0}
              // The field aligns its children to the start, so the editor stretches into a bounded row
              // to scroll inside the dialog. A label above the control takes the first row.
              className="min-h-112 flex-1 grid-rows-[minmax(0,1fr)] data-[form-effective-layout=stacked]:grid-rows-[auto_minmax(0,1fr)] data-[form-effective-layout=vertical]:grid-rows-[auto_minmax(0,1fr)] [&>.tenon-form-control-group]:min-h-0 [&>.tenon-form-control-group]:grid-rows-[minmax(0,1fr)_auto] [&>.tenon-form-control-group]:self-stretch"
            >
              <PermissionFields value={field.state.value} onChange={field.handleChange} />
            </FormField>
          )}
        </form.Field>
        {deleted && (
          <Button
            data-form-action=""
            className="h-10 pointer-coarse:h-11"
            type="button"
            variant="link"
            onClick={() => {
              modal.resolve();
              void modal.hide();
              onViewDeleted(deleted.keyword, deleted.roleId);
            }}
          >
            {t("labels.viewRestore")}
          </Button>
        )}
      </FormDialog>
    );
  },
);
