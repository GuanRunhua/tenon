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
import { useTenonFormFeedback } from "#/components/tenon/tenon-form/hooks/use-tenon-form-feedback.ts";
import { useTenonForm } from "#/components/tenon/tenon-form/hooks/use-tenon-form.ts";
import { Button } from "#/components/ui/button.tsx";
import { CardContent, CardDescription, CardHeader } from "#/components/ui/card.tsx";
import { Input } from "#/components/ui/input.tsx";
import { useCompletePasswordSetup } from "#/lib/apis/account/complete-password-setup.api.ts";
import { useUpdateLocale } from "#/lib/apis/account/update-locale.api.ts";
import { useSignOut } from "#/lib/apis/auth/sign-out.api.ts";
import { getFieldErrorMessage, isUnconfirmedWrite } from "#/lib/utils/error-message.util.ts";
import { getSafeReturnPath } from "#/lib/utils/return-path.util.ts";
import { localeSchema } from "@tenon/contracts";
import { TENON_ERRORS } from "@tenon/exceptions";

import { NEW_PASSWORD_FORM_OPTIONS } from "./-constants/new-password-form.constants.ts";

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
  const { t, i18n } = useTranslation(["auth", "common"]);
  const { me } = Route.useRouteContext();
  const { redirect: returnTo } = Route.useSearch();
  const navigate = useNavigate();
  const [hasCompleted, setHasCompleted] = useState(false);
  // Recovery repeats navigation only after the password was accepted.
  async function continueToPage() {
    await navigate({ href: getSafeReturnPath(returnTo) });
  }
  const updateLocale = useUpdateLocale();
  const completeSetup = useCompletePasswordSetup({
    onSuccess: async () => {
      // The mutation also awaits this navigation, so its rejection alone does not mean the
      // password was refused. Retiring the attempt on acceptance keeps a failed navigation out of
      // the form's feedback; CompletedAction owns it and never submits the password again. The
      // entered values stay until the success view replaces the form, for password managers.
      feedback.reset(form.state.values);
      setHasCompleted(true);
      // The account can save a language only now. A failed save opens the application in the
      // reloaded account's language, where the user can choose again.
      const locale = localeSchema.parse(i18n.language);
      if (locale !== me.locale) {
        await updateLocale.mutateAsync({ locale }).catch(() => undefined);
      }
      await continueToPage();
    },
  });
  const form = useTenonForm({
    ...NEW_PASSWORD_FORM_OPTIONS,
    errorFields: { [TENON_ERRORS.PASSWORD_REUSED.code]: "newPassword" },
    // A refused or unconfirmed password rejects into this attempt's feedback.
    onSubmit: async ({ value, idempotencyKey }) => {
      await completeSetup.mutateAsync({ newPassword: value.newPassword }, idempotencyKey);
    },
  });
  const feedback = useTenonFormFeedback(form);
  // Another person at this computer can end the session instead of choosing the password. Once
  // sign-out is sent the session may already be gone, so setup stays blocked.
  const signOut = useSignOut();
  const isSetupBlockedBySignOut =
    signOut.isPending || signOut.isSuccess || isUnconfirmedWrite(signOut.error);
  // Only the latest action's failure shows: starting one action dismisses the other's failure
  // shown at that moment, and a later failure is a new error that shows again. Dismissing leaves
  // both lifecycles alone; a form reset would restore the empty default passwords. While sign-out
  // blocks setup, recovering the session comes first and no setup failure applies.
  const [dismissedSetupError, setDismissedSetupError] = useState<unknown>();
  const [dismissedSignOutError, setDismissedSignOutError] = useState<unknown>();
  const setupError = feedback.formErrors[0];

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
            <FormMessage
              tone="error"
              error={
                isSetupBlockedBySignOut || setupError === dismissedSetupError
                  ? undefined
                  : setupError
              }
              recovery={false}
            />
            <FormPresentation profile={{ layout: "vertical" }} className="contents">
              <form
                noValidate
                className="grid gap-5"
                onSubmit={(event) => {
                  event.preventDefault();
                  if (!hasCompleted && !isSetupBlockedBySignOut) {
                    setDismissedSignOutError(signOut.error);
                    void feedback.submit();
                  }
                }}
              >
                {/* Password managers save the new password under this account name. */}
                <FormField label={t("common:fields.email")} required={false}>
                  <Input type="email" autoComplete="username" readOnly value={me.email} />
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
                      error={getFieldErrorMessage(feedback.getFieldErrors(field), t)}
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
                      error={getFieldErrorMessage(feedback.getFieldErrors(field), t)}
                      disabled={completeSetup.isPending}
                    />
                  )}
                </form.Field>
                <SubmitButton
                  isPending={completeSetup.isPending}
                  isDisabled={isSetupBlockedBySignOut}
                >
                  {t("passwordSetup.submit")}
                </SubmitButton>
                <Button
                  type="button"
                  variant="ghost"
                  disabled={completeSetup.isPending || isSetupBlockedBySignOut}
                  focusableWhenDisabled
                  className="h-10 w-full data-disabled:opacity-50"
                  onClick={() => {
                    setDismissedSetupError(setupError);
                    signOut.mutate();
                  }}
                >
                  {t("common:account.signOut")}
                </Button>
              </form>
            </FormPresentation>
            <FormMessage
              tone="error"
              error={signOut.error === dismissedSignOutError ? undefined : signOut.error}
              className="mt-5 mb-0"
            />
          </>
        )}
      </CardContent>
    </>
  );
}
