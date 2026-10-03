import { revalidateLogic, useForm } from "@tanstack/react-form";
import { createFileRoute, Link, redirect, useNavigate } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { z } from "zod";

import { CardContent, CardDescription, CardHeader } from "#/components/ui/card.tsx";
import { useSignInOptions } from "#/lib/apis/account/sign-in-options.api.ts";
import { useSignIn } from "#/lib/apis/auth/sign-in.api.ts";

import { DocumentTitle } from "./-components/document-title/document-title.tsx";
import { EmailField } from "./-components/email-field/email-field.tsx";
import { FormMessage } from "./-components/form-message/form-message.tsx";
import { PasswordField } from "./-components/password-field/password-field.tsx";
import { SubmitButton } from "./-components/submit-button/submit-button.tsx";
import { getAuthErrorKey } from "./-utils/auth-error.util.ts";
import { getSafeReturnPath } from "./-utils/return-path.util.ts";

const SIGN_IN_REASONS = ["expired", "disabled", "password-reset"] as const;

export const Route = createFileRoute("/_guest/sign-in")({
  validateSearch: z.object({
    redirect: z.string().optional().catch(undefined),
    reason: z.enum(SIGN_IN_REASONS).optional().catch(undefined),
  }),
  beforeLoad: ({ context: { me }, search }) => {
    if (me?.isPasswordSetupRequired) {
      throw redirect({ to: "/password-setup", search: { redirect: search.redirect } });
    }
    if (me) {
      throw redirect({ href: getSafeReturnPath(search.redirect) });
    }
  },
  component: SignInPage,
});

// Only presence is checked here: the server answers every wrong password with the same error.
const signInFormSchema = z.object({ email: z.email(), password: z.string().min(1) });

const REASON_KEYS = {
  expired: "signIn.expired",
  disabled: "common:errors.accountDisabled",
  "password-reset": "signIn.passwordReset",
} as const satisfies Record<(typeof SIGN_IN_REASONS)[number], string>;

function SignInPage() {
  const { t } = useTranslation(["auth", "common"]);
  const { redirect: returnTo, reason } = Route.useSearch();
  const navigate = useNavigate();
  const signInOptions = useSignInOptions();
  const signIn = useSignIn({ onSuccess: () => navigate({ href: getSafeReturnPath(returnTo) }) });
  const form = useForm({
    defaultValues: { email: "", password: "" },
    validationLogic: revalidateLogic(),
    validators: { onDynamic: signInFormSchema },
    onSubmit: ({ value }) => signIn.mutate(value),
  });

  return (
    <>
      <DocumentTitle page={t("signIn.title")} />
      <CardHeader>
        <h1 className="text-2xl font-semibold tracking-tight">{t("signIn.title")}</h1>
        <CardDescription>{t("signIn.description")}</CardDescription>
      </CardHeader>
      <CardContent>
        <FormMessage tone={signIn.isError || reason === "disabled" ? "error" : "info"}>
          {signIn.isError ? t(getAuthErrorKey(signIn.error)) : reason && t(REASON_KEYS[reason])}
        </FormMessage>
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
                error={
                  field.state.meta.errors.length > 0
                    ? t(
                        field.state.value
                          ? "common:validation.emailInvalid"
                          : "common:validation.emailRequired",
                      )
                    : undefined
                }
                disabled={signIn.isPending}
                enterKeyHint="next"
              />
            )}
          </form.Field>
          <div className="grid gap-3">
            <form.Field name="password">
              {(field) => (
                <PasswordField
                  label={t("common:fields.password")}
                  value={field.state.value}
                  onValueChange={field.handleChange}
                  onBlur={field.handleBlur}
                  autoComplete="current-password"
                  enterKeyHint="go"
                  error={
                    field.state.meta.errors.length > 0
                      ? t("common:validation.passwordRequired")
                      : undefined
                  }
                  disabled={signIn.isPending}
                />
              )}
            </form.Field>
            {/* A future "Remember me" checkbox takes the start of this row. It reserves the link's
                touch height so the form does not shift when sign-in options arrive. */}
            <div className="flex min-h-5 items-center justify-end text-sm pointer-coarse:min-h-11">
              {signInOptions.data?.canResetPassword ? (
                <Link
                  to="/forgot-password"
                  className="inline-flex items-center font-medium text-brand underline-offset-4 hover:underline pointer-coarse:min-h-11"
                >
                  {t("signIn.forgotPassword")}
                </Link>
              ) : (
                signInOptions.isSuccess && (
                  <p className="text-muted-foreground">{t("signIn.contactAdministrator")}</p>
                )
              )}
            </div>
          </div>
          <SubmitButton isPending={signIn.isPending}>{t("signIn.submit")}</SubmitButton>
          {/* Future third-party sign-in buttons follow the button, after an "or" divider. */}
        </form>
      </CardContent>
    </>
  );
}
