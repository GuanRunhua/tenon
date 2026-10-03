import { revalidateLogic, useForm } from "@tanstack/react-form";
import { createFileRoute, Link, redirect, useNavigate } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { z } from "zod";

import { buttonVariants } from "#/components/ui/button.tsx";
import { CardContent, CardDescription, CardHeader } from "#/components/ui/card.tsx";
import { useResetPassword } from "#/lib/apis/auth/reset-password.api.ts";
import { cn } from "#/lib/utils/class-names.util.ts";
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from "@tenon/contracts/schemas";

import { DocumentTitle } from "./-components/document-title/document-title.tsx";
import { FormMessage } from "./-components/form-message/form-message.tsx";
import { PasswordField } from "./-components/password-field/password-field.tsx";
import { PasswordRequirements } from "./-components/password-requirements/password-requirements.tsx";
import { SubmitButton } from "./-components/submit-button/submit-button.tsx";
import { newPasswordFormSchema } from "./-schemas/new-password-form.schema.ts";
import { getAuthErrorKey } from "./-utils/auth-error.util.ts";
import { getSafeReturnPath } from "./-utils/return-path.util.ts";

export const Route = createFileRoute("/_guest/reset-password")({
  // Better Auth's reset link redirects here with `token`, or with `error` when the token is invalid.
  validateSearch: z.object({
    redirect: z.string().optional().catch(undefined),
    token: z.string().optional().catch(undefined),
    error: z.string().optional().catch(undefined),
  }),
  beforeLoad: ({ context: { me }, search }) => {
    if (me?.isPasswordSetupRequired) {
      throw redirect({ to: "/password-setup", search: { redirect: search.redirect } });
    }
    if (me) {
      throw redirect({ href: getSafeReturnPath(search.redirect) });
    }
  },
  component: ResetPasswordPage,
});

function ResetPasswordPage() {
  const { t } = useTranslation(["auth", "common"]);
  const { token, error } = Route.useSearch();
  const navigate = useNavigate();
  const resetPassword = useResetPassword({
    onSuccess: () => navigate({ to: "/sign-in", search: { reason: "password-reset" } }),
  });
  const form = useForm({
    defaultValues: { newPassword: "", confirmPassword: "" },
    validationLogic: revalidateLogic(),
    validators: { onDynamic: newPasswordFormSchema },
    onSubmit: ({ value }) => resetPassword.mutate({ newPassword: value.newPassword, token }),
  });
  const errorKey = resetPassword.isError ? getAuthErrorKey(resetPassword.error) : undefined;
  const isLinkInvalid =
    !token || error !== undefined || errorKey === "auth:errors.resetLinkInvalid";

  return (
    <>
      <DocumentTitle page={t("resetPassword.title")} />
      <CardHeader>
        <h1 className="text-2xl font-semibold tracking-tight">{t("resetPassword.title")}</h1>
        <CardDescription>
          {t(isLinkInvalid ? "resetPassword.invalidDescription" : "resetPassword.description")}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <FormMessage tone="error">
          {isLinkInvalid ? t("errors.resetLinkInvalid") : errorKey && t(errorKey)}
        </FormMessage>
        {isLinkInvalid ? (
          <Link
            to="/forgot-password"
            className={cn(buttonVariants(), "h-10 w-full pointer-coarse:h-11")}
          >
            {t("resetPassword.requestNewLink")}
          </Link>
        ) : (
          <form
            noValidate
            className="grid gap-5"
            onSubmit={(event) => {
              event.preventDefault();
              void form.handleSubmit();
            }}
          >
            <form.Field name="newPassword">
              {(field) => (
                <PasswordField
                  label={t("common:fields.newPassword")}
                  value={field.state.value}
                  onValueChange={field.handleChange}
                  onBlur={field.handleBlur}
                  autoComplete="new-password"
                  enterKeyHint="next"
                  error={
                    field.state.meta.errors.length > 0
                      ? t("common:validation.passwordLength", {
                          min: PASSWORD_MIN_LENGTH,
                          max: PASSWORD_MAX_LENGTH,
                        })
                      : undefined
                  }
                  disabled={resetPassword.isPending}
                  description={<PasswordRequirements password={field.state.value} />}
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
                  error={
                    field.state.meta.errors.length > 0
                      ? t("common:validation.passwordMismatch")
                      : undefined
                  }
                  disabled={resetPassword.isPending}
                />
              )}
            </form.Field>
            <SubmitButton isPending={resetPassword.isPending}>
              {t("resetPassword.submit")}
            </SubmitButton>
          </form>
        )}
        <p className="mt-6 text-center text-sm">
          <Link
            to="/sign-in"
            className="inline-flex items-center font-medium text-brand underline-offset-4 hover:underline pointer-coarse:min-h-11"
          >
            {t("navigation.backToSignIn")}
          </Link>
        </p>
      </CardContent>
    </>
  );
}
