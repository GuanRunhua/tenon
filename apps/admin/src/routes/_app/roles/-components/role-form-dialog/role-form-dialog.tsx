import { Collapsible } from "@base-ui/react/collapsible";
import { Field } from "@base-ui/react/field";
import NiceModal from "@ebay/nice-modal-react";
import { RiArrowDownSLine } from "@remixicon/react";
import { revalidateLogic, useForm, useStore } from "@tanstack/react-form";
import { useEffect, useRef, useState } from "react";
import { Trans, useTranslation } from "react-i18next";
import { z } from "zod";

import { Button } from "#/components/ui/button.tsx";
import { Input } from "#/components/ui/input.tsx";
import { useCreateRole } from "#/lib/apis/role/create-role.api.ts";
import { useUpdateRole } from "#/lib/apis/role/update-role.api.ts";
import { getErrorMessage, getFieldErrorMessage } from "#/lib/utils/error-message.util.ts";
import { FormDialog } from "#/routes/_app/-components/form-dialog/form-dialog.tsx";
import type { TableDialogProps } from "#/routes/_app/-hooks/use-table-actions.ts";
import type { Role } from "@tenon/contracts";
import { createRoleInputSchema, updateRoleInputSchema } from "@tenon/contracts/schemas";
import { TENON_ERRORS, TenonRemoteException } from "@tenon/exceptions";

import { PermissionFields } from "./components/permission-fields/permission-fields.tsx";
const formSchema = createRoleInputSchema.extend({
  nameZh: z
    .string()
    .trim()
    .pipe(z.union([createRoleInputSchema.shape.nameZh.unwrap(), z.literal("")])),
});
type RoleFormDialogProps = TableDialogProps<{
  role?: Role;
  onViewDeleted: (key: string, roleId: string) => void;
}>;
// Key identity stays fixed after creation; optional Chinese text clears through the update schema.
export const RoleFormDialog = NiceModal.create(
  ({ role, onViewDeleted, ...dialog }: RoleFormDialogProps) => {
    const modal = NiceModal.useModal();
    const { t, i18n } = useTranslation(["role", "common"]);
    const create = useCreateRole();
    const update = useUpdateRole();
    const [isBasicsOpen, setIsBasicsOpen] = useState(role === undefined);
    const basicInputs = useRef(new Map<string, HTMLInputElement>());
    const [collision, setCollision] = useState<{
      field: "nameEn" | "nameZh";
      error: TenonRemoteException;
    }>();
    const [deleted, setDeleted] = useState<{
      roleId: string;
      keyword: string;
      field: "key" | "nameEn" | "nameZh";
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
        nameEn: role?.nameEn ?? "",
        nameZh: role?.nameZh ?? "",
        permissions: role?.permissions ?? [],
      },
      validationLogic: revalidateLogic(),
      validators: { onDynamic: formSchema },
      listeners: {
        onChange: ({ fieldApi }) => {
          setCollision((previous) =>
            previous &&
            (previous.field === fieldApi.name ||
              (previous.field === "nameZh" &&
                fieldApi.name === "nameEn" &&
                fieldApi.form.state.values.nameZh.trim() === ""))
              ? undefined
              : previous,
          );
          setDeleted((previous) =>
            previous &&
            (previous.field === fieldApi.name ||
              (previous.field === "nameZh" &&
                fieldApi.name === "nameEn" &&
                fieldApi.form.state.values.nameZh.trim() === ""))
              ? undefined
              : previous,
          );
        },
      },
    });
    const invalidBasic = useStore(form.store, (state) =>
      (["key", "nameEn", "nameZh"] as const).find(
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
        bodyClassName="flex min-h-0 flex-1 flex-col"
        fieldsClassName="flex min-h-0 flex-1 flex-col gap-4"
        title={
          role
            ? t("dialog.editTitle", {
                name: i18n.language === "zh-CN" ? (role.nameZh ?? role.nameEn) : role.nameEn,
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
        onSubmit={async (value, acknowledge) => {
          try {
            const nameZh = value.nameZh.trim();
            const result = role
              ? await update.mutateAsync(
                  updateRoleInputSchema.parse({
                    roleId: role.id,
                    nameEn: value.nameEn,
                    nameZh: nameZh || null,
                    permissions: value.permissions,
                  }),
                )
              : await create.mutateAsync(
                  createRoleInputSchema.parse({
                    key: value.key,
                    nameEn: value.nameEn,
                    ...(nameZh ? { nameZh } : {}),
                    permissions: value.permissions,
                  }),
                );
            acknowledge({
              rowId: result.roleId,
              message: (
                <Trans
                  ns="role"
                  i18nKey={role ? "feedback.update" : "feedback.create"}
                  values={{ name: value.nameEn.trim() }}
                />
              ),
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
                  .object({ locale: z.enum(["en", "zh-CN"]), roleId: z.uuid().optional() })
                  .safeParse(error.data);
                if (data.success) {
                  setCollision({ field: data.data.locale === "en" ? "nameEn" : "nameZh", error });
                  if (data.data.roleId) {
                    setDeleted({
                      roleId: data.data.roleId,
                      field: data.data.locale === "en" ? "nameEn" : "nameZh",
                      keyword:
                        data.data.locale === "en"
                          ? value.nameEn.trim()
                          : value.nameZh.trim() || value.nameEn.trim(),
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
          <Collapsible.Panel
            keepMounted
            className="max-h-40 overflow-y-auto overscroll-contain sm:max-h-[28dvh]"
          >
            <div className="grid gap-3 border-t p-3 md:grid-cols-3">
              {(["key", "nameEn", "nameZh"] as const).map((name) => (
                <form.Field key={name} name={name}>
                  {(field) => (
                    <Field.Root
                      className="grid gap-2"
                      invalid={field.state.meta.errors.length > 0 || collision?.field === name}
                    >
                      <Field.Label className="text-sm font-medium">
                        {t(`fields.${name}`)}
                      </Field.Label>
                      <Input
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
                    </Field.Root>
                  )}
                </form.Field>
              ))}
            </div>
          </Collapsible.Panel>
        </Collapsible.Root>
        <form.Field name="permissions">
          {(field) => (
            <div className="flex min-h-0 flex-1 flex-col gap-2">
              <PermissionFields value={field.state.value} onChange={field.handleChange} />
              {field.state.meta.errors.length > 0 && (
                <p className="text-sm text-destructive">
                  {getFieldErrorMessage(field.state.meta.errors, t)}
                </p>
              )}
            </div>
          )}
        </form.Field>
        {deleted && (
          <Button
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
