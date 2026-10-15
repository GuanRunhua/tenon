import { RiFingerprintLine, RiLoader4Line } from "@remixicon/react";
import { revalidateLogic, useForm } from "@tanstack/react-form";
import { createFileRoute, Link, redirect, useNavigate } from "@tanstack/react-router";
import { useEffect, useEffectEvent, useRef, useState } from "react";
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
import { useSignInPasskey } from "#/lib/apis/auth/sign-in-passkey.api.ts";
import { useSignIn } from "#/lib/apis/auth/sign-in.api.ts";
import {
  getErrorMessage,
  getFieldErrorMessage,
  isUnconfirmedWrite,
} from "#/lib/utils/error-message.util.ts";
import {
  isPasskeyAutofillSupported,
  isPasskeySupported,
} from "#/lib/utils/passkey-support.util.ts";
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
  const [completedMethod, setCompletedMethod] = useState<"password" | "passkey" | "autofill">();
  const [isPasskeyAvailable] = useState(isPasskeySupported);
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
  // Each method's completed authentication replaces the form with navigation-only recovery.
  function completeWith(method: NonNullable<typeof completedMethod>) {
    return async () => {
      if (!isMounted.current) {
        return;
      }
      setCompletedMethod(method);
      await continueToPage();
    };
  }
  const signIn = useSignIn({ onSuccess: completeWith("password") });
  const passkeySignIn = useSignInPasskey({ onSuccess: completeWith("passkey") });
  const passkeyAutofill = useSignInPasskey({ onSuccess: completeWith("autofill") });
  const completion =
    completedMethod &&
    { password: signIn, passkey: passkeySignIn, autofill: passkeyAutofill }[completedMethod];
  const hasCompleted = completion !== undefined;
  // The latest attempt's failure shows; starting another method clears the settled ones.
  const error = signIn.error ?? passkeySignIn.error ?? passkeyAutofill.error;
  const isLocked = isUnconfirmedWrite(error);
  const isPending = signIn.isPending || passkeySignIn.isPending;
  function clearSettledFailures() {
    signIn.reset();
    passkeySignIn.reset();
    if (!passkeyAutofill.isPending) {
      passkeyAutofill.reset();
    }
  }
  // The browser offers saved passkeys in the email field's suggestions. The client cannot abort
  // this request: a button ceremony replaces it, and leaving the page drops it with the field.
  const startAutofill = useEffectEvent(() => {
    void passkeyAutofill.mutateAsync({ autoFill: true }).catch(() => undefined);
  });
  useEffect(() => {
    let isActive = true;
    void isPasskeyAutofillSupported().then((isSupported) => {
      if (isSupported && isActive) {
        startAutofill();
      }
    });
    return () => {
      isActive = false;
    };
  }, []);
  async function signInWithPasskey() {
    if (hasCompleted || isLocked || isPending) {
      return;
    }
    clearSettledFailures();
    try {
      await passkeySignIn.mutateAsync({ autoFill: false });
    } catch {
      // Query retains the structured failure for the form message.
    }
  }
  const form = useForm({
    defaultValues: { email: "", password: "" },
    validationLogic: revalidateLogic(),
    validators: { onDynamic: signInFormSchema },
    onSubmit: async ({ value }) => {
      if (!hasCompleted && !isLocked && !passkeySignIn.isPending) {
        clearSettledFailures();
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
        {completion && (
          <CompletedAction
            isPending={completion.isPending}
            hasFailed={completion.isError}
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
              tone={error !== null || reason === "disabled" ? "error" : "info"}
              error={error}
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
                      disabled={isPending}
                      enterKeyHint="next"
                      autoComplete="username webauthn"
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
                        disabled={isPending}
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
                <SubmitButton isPending={signIn.isPending} isDisabled={isLocked || isPending}>
                  {t("signIn.submit")}
                </SubmitButton>
                {/* Future third-party sign-in buttons join the passkey button after the divider. */}
                {isPasskeyAvailable && (
                  <>
                    <div className="flex items-center gap-3 text-xs text-muted-foreground">
                      <span aria-hidden="true" className="h-px flex-1 bg-border" />
                      {t("signIn.or")}
                      <span aria-hidden="true" className="h-px flex-1 bg-border" />
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      disabled={isLocked || isPending}
                      focusableWhenDisabled
                      aria-busy={passkeySignIn.isPending}
                      className="h-10 w-full pointer-coarse:h-11"
                      onClick={() => void signInWithPasskey()}
                    >
                      {passkeySignIn.isPending ? (
                        <RiLoader4Line aria-hidden="true" className="animate-spin" />
                      ) : (
                        <RiFingerprintLine aria-hidden="true" />
                      )}
                      {t(passkeySignIn.isPending ? "signIn.passkeyPending" : "signIn.passkey")}
                    </Button>
                  </>
                )}
              </form>
            </FormPresentation>
          </>
        )}
      </CardContent>
    </>
  );
}
