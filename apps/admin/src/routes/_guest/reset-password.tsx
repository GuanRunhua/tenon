import { useSelector } from "@tanstack/react-form";
import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { z } from "zod";

import { CompletedAction } from "#/components/errors/completed-action/completed-action.tsx";
import { FormMessage } from "#/components/form/form-message/form-message.tsx";
import { PasswordRequirements } from "#/components/form/password-requirements/password-requirements.tsx";
import { DocumentTitle } from "#/components/layout/document-title/document-title.tsx";
import { useTenonFormFeedback } from "#/components/tenon/tenon-form/hooks/use-tenon-form-feedback.ts";
import { useTenonForm } from "#/components/tenon/tenon-form/hooks/use-tenon-form.ts";
import { TenonForm } from "#/components/tenon/tenon-form/tenon-form.tsx";
import { buttonVariants } from "#/components/ui/button.tsx";
import { CardContent, CardDescription, CardHeader } from "#/components/ui/card.tsx";
import { FieldGroup } from "#/components/ui/field.tsx";
import { useResetPassword } from "#/lib/apis/auth/reset-password.api.ts";
import { cn } from "#/lib/utils/class-names.util.ts";
import { isUnconfirmedWrite } from "#/lib/utils/error-message.util.ts";
import { getSafeReturnPath } from "#/lib/utils/return-path.util.ts";
import { TENON_ERRORS, TenonRemoteException } from "@tenon/exceptions";

import { NEW_PASSWORD_FORM_OPTIONS } from "./-constants/new-password-form.constants.ts";
import { useOpenNextPage } from "./-hooks/use-open-next-page.ts";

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
  const openNextPage = useOpenNextPage();
  const [hasCompleted, setHasCompleted] = useState(false);
  // The recovery action returns to sign-in without using the reset token again.
  async function continueToPage() {
    await openNextPage({ to: "/sign-in", search: { reason: "password-reset" } });
  }
  const resetPassword = useResetPassword({
    onSuccess: async () => {
      // The reset is acknowledged, so a failed navigation stays out of the form's feedback:
      // CompletedAction owns its recovery and never sends the token again.
      feedback.reset(form.state.values);
      setHasCompleted(true);
      await continueToPage();
    },
  });
  const form = useTenonForm({
    ...NEW_PASSWORD_FORM_OPTIONS,
    // The submit stays pending until the reset settles; the page's message presents a failure
    // from the mutation.
    onSubmit: async ({ value }) => {
      if (!hasCompleted && !isUnconfirmedWrite(resetPassword.error)) {
        await resetPassword.mutateAsync({ newPassword: value.newPassword, token });
      }
    },
  });
  const feedback = useTenonFormFeedback(form);
  const newPassword = useSelector(form.store, (state) => state.values.newPassword);
  const isLinkInvalid =
    !token ||
    error !== undefined ||
    (resetPassword.error instanceof TenonRemoteException &&
      resetPassword.error.code === TENON_ERRORS.INVALID_TOKEN.code);

  return (
    <>
      <DocumentTitle page={t("resetPassword.title")} />
      {!hasCompleted && (
        <CardHeader>
          <h1 className="page-heading text-2xl font-semibold">{t("resetPassword.title")}</h1>
          <CardDescription>
            {t(isLinkInvalid ? "resetPassword.invalidDescription" : "resetPassword.description")}
          </CardDescription>
        </CardHeader>
      )}
      <CardContent>
        {hasCompleted ? (
          <CompletedAction
            title={t("resetPassword.completed")}
            steps={[t("completedSteps.passwordChanged")]}
            description={t("resetPassword.openingSignIn")}
            failedDescription={t("resetPassword.signInNotOpened")}
            isPending={resetPassword.isPending}
            onContinue={continueToPage}
          />
        ) : (
          <>
            <FormMessage tone="error" error={resetPassword.error}>
              {isLinkInvalid ? t("common:errors.resetLinkInvalid") : undefined}
            </FormMessage>
            {isLinkInvalid ? (
              <Link to="/forgot-password" className={cn(buttonVariants(), "h-10 w-full")}>
                {t("resetPassword.requestNewLink")}
              </Link>
            ) : (
              <TenonForm
                form={form}
                size="xl"
                layout="vertical"
                disabled={resetPassword.isPending}
                isPresentedFailure={() => true}
              >
                <FieldGroup>
                  <form.Input
                    name="newPassword"
                    type="password"
                    label={t("common:fields.newPassword")}
                    required
                    autoComplete="new-password"
                    description={<PasswordRequirements password={newPassword} />}
                    slotProps={{ control: { enterKeyHint: "next" } }}
                  />
                  <form.Input
                    name="confirmPassword"
                    type="password"
                    label={t("common:fields.confirmPassword")}
                    required
                    autoComplete="new-password"
                    slotProps={{ control: { enterKeyHint: "go" } }}
                  />
                  <form.Submit
                    disabled={isUnconfirmedWrite(resetPassword.error)}
                    className="w-full"
                  >
                    {t("resetPassword.submit")}
                  </form.Submit>
                </FieldGroup>
              </TenonForm>
            )}
          </>
        )}
        {/* Once reset, the result's own transition and Continue lead to sign-in. */}
        {!hasCompleted && (
          <p className="mt-6 text-center text-sm">
            <Link
              to="/sign-in"
              className="inline-flex items-center font-medium text-tn-brand-solid underline-offset-4 hover:underline pointer-coarse:min-h-11"
            >
              {t("navigation.backToSignIn")}
            </Link>
          </p>
        )}
      </CardContent>
    </>
  );
}
