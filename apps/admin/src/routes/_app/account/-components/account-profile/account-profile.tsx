import { revalidateLogic, useForm, useSelector } from "@tanstack/react-form";
import { useQueryClient } from "@tanstack/react-query";
import type { ShouldBlockFn } from "@tanstack/react-router";
import { useBlocker } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { FormField } from "#/components/form/form-field/form-field.tsx";
import { FormMessage } from "#/components/form/form-message/form-message.tsx";
import { FormPresentation } from "#/components/form/form-presentation/form-presentation.tsx";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "#/components/ui/alert-dialog.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Input } from "#/components/ui/input.tsx";
import { useCurrentAccount } from "#/hooks/use-current-account.ts";
import { usePageTabsStore } from "#/hooks/use-page-tabs.ts";
import { getAccountCacheIdentity } from "#/lib/apis/account/me.api.ts";
import { useUpdateProfile } from "#/lib/apis/account/update-profile.api.ts";
import { getFieldErrorMessage, isUnconfirmedWrite } from "#/lib/utils/error-message.util.ts";
import { getFormErrors } from "#/lib/utils/form-error.util.ts";
import type { FormFieldError } from "#/lib/utils/form-error.util.ts";
import { formatDateValue } from "#/routes/_app/-utils/value-format.util.ts";
import { updateProfileInputSchema } from "@tenon/contracts/schemas";

// The mounted form owns its draft; presentation and preference replies never reinitialize it.
export function AccountProfile({ isCompact }: { isCompact: boolean }) {
  const { t, i18n } = useTranslation(["account", "common"]);
  const { account, identity } = useCurrentAccount();
  const [owner] = useState(identity);
  const queryClient = useQueryClient();
  const tabs = usePageTabsStore();
  const update = useUpdateProfile();
  const [error, setError] = useState<unknown>();
  const [isUnconfirmed, setIsUnconfirmed] = useState(false);
  const [isSaved, setIsSaved] = useState(false);
  const [isRefreshBlocked, setIsRefreshBlocked] = useState(false);
  const cancel = useRef<HTMLButtonElement>(null);
  const refreshDecision = useRef<((accepted: boolean) => void) | undefined>(undefined);
  const form = useForm({
    defaultValues: { name: account?.name ?? "" },
    validationLogic: revalidateLogic(),
    validators: { onDynamic: updateProfileInputSchema },
    listeners: {
      onChange: () => {
        if (!isUnconfirmed) {
          setError(undefined);
        }
        setIsSaved(false);
      },
    },
    onSubmit: async ({ value }) => {
      if (isUnconfirmed) {
        return;
      }
      setError(undefined);
      try {
        const acknowledged = await update.mutateAsync(value);
        if (getAccountCacheIdentity(queryClient) !== owner) {
          return;
        }
        form.reset({ name: acknowledged.name });
        setIsSaved(true);
      } catch (failure) {
        const result = getFormErrors(failure, { name: Array<FormFieldError>() });
        form.setFieldMeta("name", (meta) => ({
          ...meta,
          errorMap: { ...meta.errorMap, onServer: result.fields.name },
        }));
        setError(result.formError);
        setIsUnconfirmed(isUnconfirmedWrite(failure));
      }
    },
  });
  const isDirty = useSelector(form.store, (state) => state.isDirty);
  const isSubmitting = useSelector(form.store, (state) => state.isSubmitting);
  const hasDraft = useCallback(
    () =>
      owner !== undefined &&
      owner === getAccountCacheIdentity(queryClient) &&
      (form.state.isDirty || form.state.isSubmitting),
    [owner, queryClient, form],
  );
  const shouldBlock = useCallback<ShouldBlockFn>(
    ({ current, next }) => {
      if (!hasDraft()) {
        return false;
      }
      if (next.pathname !== current.pathname) {
        return true;
      }
      const currentSection =
        current.routeId === "/_app/account/" ? current.search.section : undefined;
      const nextSection = next.routeId === "/_app/account/" ? next.search.section : undefined;
      return (
        (nextSection ?? "profile") !== "profile" ||
        (isCompact && currentSection === "profile" && nextSection === undefined)
      );
    },
    [hasDraft, isCompact],
  );
  const blocker = useBlocker({
    disabled: !isDirty && !isSubmitting,
    enableBeforeUnload: hasDraft,
    withResolver: true,
    shouldBlockFn: shouldBlock,
  });
  const currentName = account?.name;
  const lastSignIn = formatDateValue(account?.lastSignInAt, i18n.language, "dateTime");
  useEffect(() => {
    if (currentName !== undefined && !form.state.isDirty && !form.state.isSubmitting) {
      form.reset({ name: currentName });
    }
  }, [currentName, form]);
  useEffect(() => {
    const unregister = tabs.getState().registerBeforeRefresh(async () => {
      if (!hasDraft()) {
        return true;
      }
      setIsRefreshBlocked(true);
      return new Promise<boolean>((resolve) => {
        refreshDecision.current = resolve;
      });
    });
    return () => {
      unregister();
      refreshDecision.current?.(false);
    };
  }, [tabs, hasDraft]);
  function decide(accepted: boolean) {
    if (accepted && form.state.isSubmitting) {
      return;
    }
    if (accepted) {
      form.reset({ name: account?.name ?? "" });
    }
    if (blocker.status === "blocked") {
      if (accepted) {
        blocker.proceed();
      } else {
        blocker.reset();
      }
    }
    refreshDecision.current?.(accepted);
    refreshDecision.current = undefined;
    setIsRefreshBlocked(false);
  }
  return (
    <>
      <h2 className="text-lg font-semibold">{t("sections.profile")}</h2>
      <p className="mt-1 text-sm text-muted-foreground">{t("profile.description")}</p>
      <FormPresentation profile={{ layout: "vertical" }} className="mt-6">
        <form
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            void form.handleSubmit();
          }}
        >
          <fieldset disabled={isSubmitting} className="grid items-start gap-5 sm:grid-cols-2">
            <form.Field name="name">
              {(field) => (
                <FormField
                  label={t("common:fields.name")}
                  required
                  invalid={field.state.meta.errors.length > 0}
                  error={getFieldErrorMessage(field.state.meta.errors, t)}
                >
                  <Input
                    required
                    name="name"
                    autoComplete="name"
                    value={field.state.value}
                    onChange={(event) => {
                      form.setFieldMeta("name", (meta) => ({
                        ...meta,
                        errorMap: { ...meta.errorMap, onServer: undefined },
                      }));
                      field.handleChange(event.target.value);
                    }}
                    onBlur={field.handleBlur}
                  />
                </FormField>
              )}
            </form.Field>
            <FormField label={t("common:fields.email")} required={false}>
              <Input
                name="email"
                autoComplete="email"
                value={account?.email ?? ""}
                readOnly
                aria-describedby="account-email-note"
                className="bg-muted/40"
              />
              <p id="account-email-note" className="mt-2 text-xs text-muted-foreground">
                {t("profile.emailDescription")}
              </p>
            </FormField>
          </fieldset>
          <FormMessage tone="error" error={error} />
          <div className="mt-8 flex flex-wrap items-center justify-between gap-4 border-t pt-5">
            <p className="text-sm text-muted-foreground">
              {t("profile.lastSignIn")}:{" "}
              {lastSignIn ? (
                <time dateTime={lastSignIn.dateTime} className="tabular-nums">
                  {lastSignIn.text}
                </time>
              ) : (
                t("profile.never")
              )}
            </p>
            <div className="flex items-center gap-3">
              {isSaved && (
                <span role="status" className="text-sm text-muted-foreground">
                  {t("profile.saved")}
                </span>
              )}
              <Button type="submit" disabled={isSubmitting || isUnconfirmed || !isDirty}>
                {t("common:actions.save")}
              </Button>
            </div>
          </div>
        </form>
      </FormPresentation>
      <AlertDialog
        open={blocker.status === "blocked" || isRefreshBlocked}
        onOpenChange={(open) => {
          if (!open) {
            decide(false);
          }
        }}
      >
        <AlertDialogContent initialFocus={cancel}>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("common:discard.title")}</AlertDialogTitle>
            <AlertDialogDescription>{t("common:discard.description")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <Button variant="outline" ref={cancel} onClick={() => decide(false)}>
              {t("common:actions.keepEditing")}
            </Button>
            <Button variant="destructive" disabled={isSubmitting} onClick={() => decide(true)}>
              {t("common:actions.discard")}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
