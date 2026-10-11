import { revalidateLogic, useForm } from "@tanstack/react-form";
import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { Trans, useTranslation } from "react-i18next";
import { z } from "zod";

import { EmailField } from "#/components/form/email-field/email-field.tsx";
import { FormMessage } from "#/components/form/form-message/form-message.tsx";
import { FormPresentation } from "#/components/form/form-presentation/form-presentation.tsx";
import { SubmitButton } from "#/components/form/submit-button/submit-button.tsx";
import { DocumentTitle } from "#/components/layout/document-title/document-title.tsx";
import { CardContent, CardDescription, CardHeader } from "#/components/ui/card.tsx";
import { useRequestPasswordReset } from "#/lib/apis/auth/request-password-reset.api.ts";
import { getFieldErrorMessage, isUnconfirmedWrite } from "#/lib/utils/error-message.util.ts";
import { getSafeReturnPath } from "#/lib/utils/return-path.util.ts";

export const Route = createFileRoute("/_guest/forgot-password")({
  validateSearch: z.object({ redirect: z.string().optional().catch(undefined) }),
  beforeLoad: ({ context: { me }, search }) => {
    if (me?.isPasswordSetupRequired) {
      throw redirect({ to: "/password-setup", search: { redirect: search.redirect } });
    }
    if (me) {
      throw redirect({ href: getSafeReturnPath(search.redirect) });
    }
  },
  component: ForgotPasswordPage,
});

// Presence comes before format, so an empty email asks for a value.
const forgotPasswordFormSchema = z.object({ email: z.string().min(1).pipe(z.email()) });

// Keep reset requests private and retain the entered address after recoverable failures.
function ForgotPasswordPage() {
  const { t } = useTranslation(["auth", "common"]);
  const requestReset = useRequestPasswordReset();
  const form = useForm({
    defaultValues: { email: "" },
    validationLogic: revalidateLogic(),
    validators: { onDynamic: forgotPasswordFormSchema },
    onSubmit: ({ value }) => {
      if (!isUnconfirmedWrite(requestReset.error)) {
        requestReset.mutate(value);
      }
    },
  });

  return (
    <>
      <DocumentTitle page={t("forgotPassword.title")} />
      <CardHeader>
        <h1 className="text-2xl font-semibold tracking-tight">{t("forgotPassword.title")}</h1>
        <CardDescription>{t("forgotPassword.description")}</CardDescription>
      </CardHeader>
      <CardContent>
        {/* The API answers the same way whether or not the account exists, and so does this page. */}
        <FormMessage tone={requestReset.isError ? "error" : "info"} error={requestReset.error}>
          {requestReset.isSuccess && (
            // A long address moves to its own line whole and breaks only when wider than the card.
            <Trans
              t={t}
              i18nKey="forgotPassword.sent"
              values={{ email: requestReset.variables.email }}
              components={{
                email: (
                  <span className="inline-block max-w-full font-medium [overflow-wrap:anywhere]" />
                ),
              }}
            />
          )}
        </FormMessage>
        <FormPresentation profile={{ layout: "vertical" }} className="contents">
          <form
            noValidate
            className="grid gap-5"
            onSubmit={(event) => {
              event.preventDefault();
              void form.handleSubmit();
            }}
          >
            <form.Field name="email">
              {(field) => (
                <EmailField
                  value={field.state.value}
                  onValueChange={field.handleChange}
                  onBlur={field.handleBlur}
                  error={getFieldErrorMessage(field.state.meta.errors, t)}
                  disabled={requestReset.isPending}
                  enterKeyHint="send"
                />
              )}
            </form.Field>
            <SubmitButton
              isPending={requestReset.isPending}
              isDisabled={isUnconfirmedWrite(requestReset.error)}
            >
              {t("forgotPassword.submit")}
            </SubmitButton>
          </form>
        </FormPresentation>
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
