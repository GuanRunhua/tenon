import { revalidateLogic, useForm } from "@tanstack/react-form";
import { createFileRoute, Link, redirect, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { z } from "zod";

import { CompletedAction } from "#/components/errors/completed-action/completed-action.tsx";
import { ErrorReference } from "#/components/errors/error-reference/error-reference.tsx";
import { EmailField } from "#/components/form/email-field/email-field.tsx";
import { FormMessage } from "#/components/form/form-message/form-message.tsx";
import { FormPresentation } from "#/components/form/form-presentation/form-presentation.tsx";
import { PasswordField } from "#/components/form/password-field/password-field.tsx";
import { SubmitButton } from "#/components/form/submit-button/submit-button.tsx";
import { DocumentTitle } from "#/components/layout/document-title/document-title.tsx";
import { Button } from "#/components/ui/button.tsx";
import { CardContent, CardDescription, CardHeader } from "#/components/ui/card.tsx";
import { useGetSignInOptions } from "#/lib/apis/account/get-sign-in-options.api.ts";
import { useSendTwoFactorEmail } from "#/lib/apis/auth/send-two-factor-email.api.ts";
import { useSignIn } from "#/lib/apis/auth/sign-in.api.ts";
import {
  getErrorMessage,
  getFieldErrorMessage,
  isUnconfirmedWrite,
} from "#/lib/utils/error-message.util.ts";
import { getSafeReturnPath } from "#/lib/utils/return-path.util.ts";

import { SignInTwoFactor } from "./-components/sign-in-two-factor/sign-in-two-factor.tsx";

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

// Presence comes before format, so an empty email asks for a value. Only the password's presence is
// checked: the server answers every wrong password with the same error.
const signInFormSchema = z.object({
  email: z.string().min(1).pipe(z.email()),
  password: z.string().min(1),
});

const REASON_KEYS = {
  expired: "signIn.expired",
  disabled: "common:errors.accountDisabled",
  "password-reset": "signIn.passwordReset",
} as const satisfies Record<(typeof SIGN_IN_REASONS)[number], string>;

// Keep credential failures local and recover a completed sign-in without sending credentials again.
function SignInPage() {
  const { t } = useTranslation(["auth", "common"]);
  const { redirect: returnTo, reason } = Route.useSearch();
  const navigate = useNavigate();
  const signInOptions = useGetSignInOptions();
  const isMounted = useRef(false);
  useEffect(() => {
    isMounted.current = true;
    return () => {
      isMounted.current = false;
    };
  }, []);
  const [hasCompleted, setHasCompleted] = useState(false);
  const [challenge, setChallenge] = useState<{
    email: string;
    methods: string[];
    initialEmailSend?: Promise<void>;
  }>();
  const sendEmail = useSendTwoFactorEmail();
  // A successful session can retry its navigation without repeating sign-in.
  async function continueToPage() {
    await navigate({ href: getSafeReturnPath(returnTo) });
  }
  const signIn = useSignIn({
    onSuccess: async () => {
      if (!isMounted.current) {
        return;
      }
      setHasCompleted(true);
      await continueToPage();
    },
  });
  const form = useForm({
    defaultValues: { email: "", password: "" },
    validationLogic: revalidateLogic(),
    validators: { onDynamic: signInFormSchema },
    onSubmit: async ({ value }) => {
      if (!hasCompleted && !isUnconfirmedWrite(signIn.error)) {
        try {
          const result = await signIn.mutateAsync(value);
          if (!isMounted.current) {
            return;
          }
          if (result) {
            form.setFieldValue("password", "");
            const methods = result.twoFactorMethods;
            const initialEmailSend =
              !methods.includes("totp") && methods.includes("otp")
                ? sendEmail.mutateAsync()
                : undefined;
            void initialEmailSend?.catch(() => undefined);
            setChallenge({ email: value.email, methods, initialEmailSend });
          }
        } catch {
          // Query retains the structured failure for the password form.
        }
      }
    },
  });

  return (
    <>
      <DocumentTitle page={t("signIn.title")} />
      <CardHeader>
        <h1 className="text-2xl font-semibold tracking-tight">{t("signIn.title")}</h1>
        <CardDescription>
          {t(challenge ? "twoFactor.description" : "signIn.description")}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {hasCompleted && (
          <CompletedAction
            isPending={signIn.isPending}
            hasFailed={signIn.isError}
            onContinue={continueToPage}
          />
        )}
        {!hasCompleted && challenge && (
          <SignInTwoFactor
            email={challenge.email}
            methods={challenge.methods}
            initialEmailSend={challenge.initialEmailSend}
            onContinue={continueToPage}
            onBack={() => {
              setChallenge(undefined);
              signIn.reset();
              form.reset({ email: challenge.email, password: "" }, { keepDefaultValues: true });
            }}
          />
        )}
        {!hasCompleted && !challenge && (
          <>
            <FormMessage
              tone={signIn.isError || reason === "disabled" ? "error" : "info"}
              error={signIn.error}
            >
              {reason && t(REASON_KEYS[reason])}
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
                        error={getFieldErrorMessage(field.state.meta.errors, t)}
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
                      signInOptions.data && (
                        <p className="text-muted-foreground">{t("signIn.contactAdministrator")}</p>
                      )
                    )}
                  </div>
                </div>
                {signInOptions.isError && getErrorMessage(signInOptions.error, t) && (
                  <div role="alert" className="text-sm text-destructive">
                    <p>
                      {signInOptions.data
                        ? t("common:errors.backgroundRefresh")
                        : getErrorMessage(signInOptions.error, t)}
                      <ErrorReference error={signInOptions.error} />
                    </p>
                    <Button
                      type="button"
                      variant="link"
                      className="h-auto p-0"
                      onClick={() => void signInOptions.refetch()}
                    >
                      {t("common:navigation.retry")}
                    </Button>
                  </div>
                )}
                <SubmitButton
                  isPending={signIn.isPending}
                  isDisabled={isUnconfirmedWrite(signIn.error)}
                >
                  {t("signIn.submit")}
                </SubmitButton>
                {/* Future third-party sign-in buttons follow the button, after an "or" divider. */}
              </form>
            </FormPresentation>
          </>
        )}
      </CardContent>
    </>
  );
}
