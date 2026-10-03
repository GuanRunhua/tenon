import { Field } from "@base-ui/react/field";
import { revalidateLogic, useForm } from "@tanstack/react-form";
import { createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { z } from "zod";

import { CardContent, CardDescription, CardHeader } from "#/components/ui/card.tsx";
import { Input } from "#/components/ui/input.tsx";
import { useCompletePasswordSetup } from "#/lib/apis/account/complete-password-setup.api.ts";
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from "@tenon/contracts/schemas";

import { DocumentTitle } from "./-components/document-title/document-title.tsx";
import { FormMessage } from "./-components/form-message/form-message.tsx";
import { PasswordField } from "./-components/password-field/password-field.tsx";
import { PasswordRequirements } from "./-components/password-requirements/password-requirements.tsx";
import { SubmitButton } from "./-components/submit-button/submit-button.tsx";
import { newPasswordFormSchema } from "./-schemas/new-password-form.schema.ts";
import { getAuthErrorKey } from "./-utils/auth-error.util.ts";
import { getSafeReturnPath } from "./-utils/return-path.util.ts";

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

function PasswordSetupPage() {
  const { t } = useTranslation(["auth", "common"]);
  const { me } = Route.useRouteContext();
  const { redirect: returnTo } = Route.useSearch();
  const navigate = useNavigate();
  const completeSetup = useCompletePasswordSetup({
    onSuccess: () => navigate({ href: getSafeReturnPath(returnTo) }),
  });
  const form = useForm({
    defaultValues: { newPassword: "", confirmPassword: "" },
    validationLogic: revalidateLogic(),
    validators: { onDynamic: newPasswordFormSchema },
    onSubmit: ({ value }) => completeSetup.mutate({ newPassword: value.newPassword }),
  });
  const errorKey = completeSetup.isError ? getAuthErrorKey(completeSetup.error) : undefined;

  return (
    <>
      <DocumentTitle page={t("passwordSetup.title")} />
      <CardHeader>
        <h1 className="text-2xl font-semibold tracking-tight">{t("passwordSetup.title")}</h1>
        <CardDescription>{t("passwordSetup.description")}</CardDescription>
      </CardHeader>
      <CardContent>
        <FormMessage tone="error">
          {errorKey && errorKey !== "common:errors.passwordReused" ? t(errorKey) : undefined}
        </FormMessage>
        <form
          noValidate
          className="grid gap-5"
          onSubmit={(event) => {
            event.preventDefault();
            void form.handleSubmit();
          }}
        >
          {/* Password managers save the new password under this account name. */}
          <Field.Root className="grid gap-2">
            <Field.Label className="text-sm font-medium">{t("common:fields.email")}</Field.Label>
            <Input
              type="email"
              autoComplete="username"
              readOnly
              value={me.email}
              className="h-10 bg-muted/60 pointer-coarse:h-11"
            />
          </Field.Root>
          <form.Field name="newPassword">
            {(field) => {
              let error: string | undefined;
              if (field.state.meta.errors.length > 0) {
                error = t("common:validation.passwordLength", {
                  min: PASSWORD_MIN_LENGTH,
                  max: PASSWORD_MAX_LENGTH,
                });
              } else if (
                // The server rejects the initial password; show that on this field until it changes.
                errorKey === "common:errors.passwordReused" &&
                field.state.value === completeSetup.variables?.newPassword
              ) {
                error = t("common:errors.passwordReused");
              }
              return (
                <PasswordField
                  label={t("common:fields.newPassword")}
                  value={field.state.value}
                  onValueChange={field.handleChange}
                  onBlur={field.handleBlur}
                  autoComplete="new-password"
                  enterKeyHint="next"
                  error={error}
                  disabled={completeSetup.isPending}
                  description={
                    <PasswordRequirements password={field.state.value} isPasswordSetup />
                  }
                />
              );
            }}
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
                error={
                  field.state.meta.errors.length > 0
                    ? t("common:validation.passwordMismatch")
                    : undefined
                }
                disabled={completeSetup.isPending}
              />
            )}
          </form.Field>
          <SubmitButton isPending={completeSetup.isPending}>
            {t("passwordSetup.submit")}
          </SubmitButton>
        </form>
      </CardContent>
    </>
  );
}
