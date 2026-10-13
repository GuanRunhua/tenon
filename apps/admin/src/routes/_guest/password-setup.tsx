import { useForm } from "@tanstack/react-form";
import { createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { z } from "zod";

import { CompletedAction } from "#/components/errors/completed-action/completed-action.tsx";
import { FormField } from "#/components/form/form-field/form-field.tsx";
import { FormMessage } from "#/components/form/form-message/form-message.tsx";
import { FormPresentation } from "#/components/form/form-presentation/form-presentation.tsx";
import { PasswordField } from "#/components/form/password-field/password-field.tsx";
import { PasswordRequirements } from "#/components/form/password-requirements/password-requirements.tsx";
import { SubmitButton } from "#/components/form/submit-button/submit-button.tsx";
import { DocumentTitle } from "#/components/layout/document-title/document-title.tsx";
import { CardContent, CardDescription, CardHeader } from "#/components/ui/card.tsx";
import { Input } from "#/components/ui/input.tsx";
import { useCompletePasswordSetup } from "#/lib/apis/account/complete-password-setup.api.ts";
import { getFieldErrorMessage, isUnconfirmedWrite } from "#/lib/utils/error-message.util.ts";
import { getSafeReturnPath } from "#/lib/utils/return-path.util.ts";

import {
  NEW_PASSWORD_FORM_OPTIONS,
  NEW_PASSWORD_FIELDS,
} from "./-constants/new-password-form.constants.ts";
import { getPasswordFormErrors } from "./-utils/password-form-error.util.ts";

export const Route = createFileRoute("/_guest/password-setup")({
  validateSearch: z.object({ redirect: z.string().optional().catch(undefined) }),
  beforeLoad: ({ context: { me }, search }) => {
    if (!me) {
      throw redirect({ to: "/sign-in", search: { redirect: search.redirect } });
    }
    if (!me.isPasswordSetupRequired) {
      throw redirect({ href: getSafeReturnPath(search.redirect) });
    }
    return { me };
  },
  component: PasswordSetupPage,
});

// Keep first-password failures attached to their controls and retain acknowledgement before navigating.
function PasswordSetupPage() {
  const { t } = useTranslation(["auth", "common"]);
  const { me } = Route.useRouteContext();
  const { redirect: returnTo } = Route.useSearch();
  const navigate = useNavigate();
  const [hasCompleted, setHasCompleted] = useState(false);
  // Recovery repeats navigation only after the password was accepted.
  async function continueToPage() {
    await navigate({ href: getSafeReturnPath(returnTo) });
  }
  const completeSetup = useCompletePasswordSetup({
    onSuccess: async () => {
      setHasCompleted(true);
      await continueToPage();
    },
  });
  const form = useForm({
    ...NEW_PASSWORD_FORM_OPTIONS,
    onSubmit: ({ value, formApi }) => {
      if (hasCompleted || isUnconfirmedWrite(completeSetup.error)) {
        return;
      }
      completeSetup.mutate(
        { newPassword: value.newPassword },
        {
          onError: (error) => {
            const { fields } = getPasswordFormErrors(error);
            for (const name of NEW_PASSWORD_FIELDS) {
              formApi.setFieldMeta(name, (previous) => ({
                ...previous,
                errorMap: {
                  ...previous.errorMap,
                  onServer: fields[name].length ? fields[name] : undefined,
                },
              }));
            }
          },
        },
      );
    },
  });
  const { formError } = getPasswordFormErrors(completeSetup.error);

  return (
    <>
      <DocumentTitle page={t("passwordSetup.title")} />
      <CardHeader>
        <h1 className="text-2xl font-semibold tracking-tight">{t("passwordSetup.title")}</h1>
        <CardDescription>{t("passwordSetup.description")}</CardDescription>
      </CardHeader>
      <CardContent>
        {hasCompleted ? (
          <CompletedAction
            isPending={completeSetup.isPending}
            hasFailed={completeSetup.isError}
            onContinue={continueToPage}
          />
        ) : (
          <>
            <FormMessage tone="error" error={formError} />
            <FormPresentation profile={{ layout: "vertical" }} className="contents">
              <form
                noValidate
                className="grid gap-5"
                onSubmit={(event) => {
                  event.preventDefault();
                  void form.handleSubmit();
                }}
              >
                {/* Password managers save the new password under this account name. */}
                <FormField label={t("common:fields.email")} required={false}>
                  <Input
                    type="email"
                    autoComplete="username"
                    readOnly
                    value={me.email}
                    className="h-10 bg-muted/60 pointer-coarse:h-11"
                  />
                </FormField>
                <form.Field name="newPassword">
                  {(field) => (
                    <PasswordField
                      label={t("common:fields.newPassword")}
                      value={field.state.value}
                      onValueChange={field.handleChange}
                      onBlur={field.handleBlur}
                      autoComplete="new-password"
                      enterKeyHint="next"
                      error={getFieldErrorMessage(field.state.meta.errors, t)}
                      disabled={completeSetup.isPending}
                      description={
                        <PasswordRequirements password={field.state.value} isPasswordSetup />
                      }
                    />
                  )}
                </form.Field>
                <form.Field name="confirmPassword">
                  {(field) => (
                    <PasswordField
                      label={t("common:fields.confirmPassword")}
                      value={field.state.value}
                      onValueChange={field.handleChange}
                      onBlur={field.handleBlur}
                      autoComplete="new-password"
                      enterKeyHint="go"
                      error={getFieldErrorMessage(field.state.meta.errors, t)}
                      disabled={completeSetup.isPending}
                    />
                  )}
                </form.Field>
                <SubmitButton
                  isPending={completeSetup.isPending}
                  isDisabled={isUnconfirmedWrite(completeSetup.error)}
                >
                  {t("passwordSetup.submit")}
                </SubmitButton>
              </form>
            </FormPresentation>
          </>
        )}
      </CardContent>
    </>
  );
}
