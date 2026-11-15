import { useForm } from "@tanstack/react-form";
import { createFileRoute, Link, redirect, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { z } from "zod";

import { CompletedAction } from "#/components/errors/completed-action/completed-action.tsx";
import { FormMessage } from "#/components/form/form-message/form-message.tsx";
import { FormPresentation } from "#/components/form/form-presentation/form-presentation.tsx";
import { PasswordField } from "#/components/form/password-field/password-field.tsx";
import { PasswordRequirements } from "#/components/form/password-requirements/password-requirements.tsx";
import { SubmitButton } from "#/components/form/submit-button/submit-button.tsx";
import { DocumentTitle } from "#/components/layout/document-title/document-title.tsx";
import { buttonVariants } from "#/components/ui/button.tsx";
import { CardContent, CardDescription, CardHeader } from "#/components/ui/card.tsx";
import { useResetPassword } from "#/lib/apis/auth/reset-password.api.ts";
import { cn } from "#/lib/utils/class-names.util.ts";
import { getFieldErrorMessage, isUnconfirmedWrite } from "#/lib/utils/error-message.util.ts";
import { getSafeReturnPath } from "#/lib/utils/return-path.util.ts";
import { TENON_ERRORS, TenonRemoteException } from "@tenon/exceptions";

import { NEW_PASSWORD_FORM_OPTIONS } from "./-constants/new-password-form.constants.ts";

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

// Retain a successful reset even when its follow-up navigation fails, so the password is never resubmitted.
function ResetPasswordPage() {
  const { t } = useTranslation(["auth", "common"]);
  const { token, error } = Route.useSearch();
  const navigate = useNavigate();
  const [hasCompleted, setHasCompleted] = useState(false);
  // The recovery action returns to sign-in without using the reset token again.
  async function continueToPage() {
    await navigate({ to: "/sign-in", search: { reason: "password-reset" } });
  }
  const resetPassword = useResetPassword({
    onSuccess: async () => {
      setHasCompleted(true);
      await continueToPage();
    },
  });
  const form = useForm({
    ...NEW_PASSWORD_FORM_OPTIONS,
    onSubmit: ({ value }) => {
      if (!hasCompleted && !isUnconfirmedWrite(resetPassword.error)) {
        resetPassword.mutate({ newPassword: value.newPassword, token });
      }
    },
  });
  const isLinkInvalid =
    !token ||
    error !== undefined ||
    (resetPassword.error instanceof TenonRemoteException &&
      resetPassword.error.code === TENON_ERRORS.INVALID_TOKEN.code);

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
        {hasCompleted ? (
          <CompletedAction
            isPending={resetPassword.isPending}
            hasFailed={resetPassword.isError}
            onContinue={continueToPage}
          />
        ) : (
          <>
            <FormMessage tone="error" error={resetPassword.error}>
              {isLinkInvalid ? t("common:errors.resetLinkInvalid") : undefined}
            </FormMessage>
            {isLinkInvalid ? (
              <Link
                to="/forgot-password"
                className={cn(buttonVariants(), "h-10 w-full pointer-coarse:h-11")}
              >
                {t("resetPassword.requestNewLink")}
              </Link>
            ) : (
              <FormPresentation profile={{ layout: "vertical" }} className="contents">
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
                        error={getFieldErrorMessage(field.state.meta.errors, t)}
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
                        error={getFieldErrorMessage(field.state.meta.errors, t)}
                        disabled={resetPassword.isPending}
                      />
                    )}
                  </form.Field>
                  <SubmitButton
                    isPending={resetPassword.isPending}
                    isDisabled={isUnconfirmedWrite(resetPassword.error)}
                  >
                    {t("resetPassword.submit")}
                  </SubmitButton>
                </form>
              </FormPresentation>
            )}
          </>
        )}
        <p className="mt-6 text-center text-sm">
          <Link
            to="/sign-in"
            className="inline-flex items-center font-medium text-tn-brand-solid underline-offset-4 hover:underline pointer-coarse:min-h-11"
          >
            {t("navigation.backToSignIn")}
          </Link>
        </p>
      </CardContent>
    </>
  );
}
