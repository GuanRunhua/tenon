import { RiFingerprintLine, RiLoader4Line } from "@remixicon/react";
import { revalidateLogic } from "@tanstack/react-form";
import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { z } from "zod";

import { CompletedAction } from "#/components/errors/completed-action/completed-action.tsx";
import { ReadErrorAlert } from "#/components/errors/read-error-alert/read-error-alert.tsx";
import { FormMessage } from "#/components/form/form-message/form-message.tsx";
import { DocumentTitle } from "#/components/layout/document-title/document-title.tsx";
import { useTenonFormFeedback } from "#/components/tenon/tenon-form/hooks/use-tenon-form-feedback.ts";
import { useTenonForm } from "#/components/tenon/tenon-form/hooks/use-tenon-form.ts";
import { TenonForm } from "#/components/tenon/tenon-form/tenon-form.tsx";
import { Button } from "#/components/ui/button.tsx";
import { CardContent, CardDescription, CardHeader } from "#/components/ui/card.tsx";
import { FieldGroup } from "#/components/ui/field.tsx";
import { useGetSignInOptions } from "#/lib/apis/account/get-sign-in-options.api.ts";
import { useSendTwoFactorEmail } from "#/lib/apis/auth/send-two-factor-email.api.ts";
import { useSignInPasskey } from "#/lib/apis/auth/sign-in-passkey.api.ts";
import { useSignIn } from "#/lib/apis/auth/sign-in.api.ts";
import { isDemoMode } from "#/lib/utils/demo-mode.util.ts";
import { getErrorMessage, isUnconfirmedWrite } from "#/lib/utils/error-message.util.ts";
import {
  isPasskeyAutofillSupported,
  isPasskeySupported,
} from "#/lib/utils/passkey-support.util.ts";
import { getSafeReturnPath } from "#/lib/utils/return-path.util.ts";
import { TENON_ERRORS, TenonRemoteException } from "@tenon/exceptions";

import { SignInTwoFactor } from "./-components/sign-in-two-factor/sign-in-two-factor.tsx";
import { useOpenNextPage } from "./-hooks/use-open-next-page.ts";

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

const DEMO_CREDENTIALS = { email: "demo@example.test", password: "demo12345" };

// Outside the public Demo, optional build hints never prefill credentials.
function readSignInPlaceholder(value: unknown) {
  return typeof value === "string" && value !== "" ? value : undefined;
}

// Keep credential failures local and recover a completed sign-in without sending credentials again.
function SignInPage() {
  const { t } = useTranslation(["auth", "common"]);
  const isDemo = isDemoMode();
  const emailPlaceholder = isDemo
    ? DEMO_CREDENTIALS.email
    : readSignInPlaceholder(import.meta.env.VITE_DEMO_SIGN_IN_EMAIL);
  const passwordPlaceholder = isDemo
    ? DEMO_CREDENTIALS.password
    : readSignInPlaceholder(import.meta.env.VITE_DEMO_SIGN_IN_PASSWORD);
  const { redirect: returnTo, reason } = Route.useSearch();
  const openNextPage = useOpenNextPage();
  const capability = useGetSignInOptions();
  const isMounted = useRef(false);
  useEffect(() => {
    isMounted.current = true;
    return () => {
      isMounted.current = false;
    };
  }, []);
  const [completedMethod, setCompletedMethod] = useState<"password" | "passkey" | "autofill">();
  const [isPasskeyAvailable] = useState(() => !isDemoMode() && isPasskeySupported());
  // Only a precise pointer focuses the email at once: on touch screens the keyboard would cover the page.
  const [isFinePointer] = useState(() => matchMedia("(pointer: fine)").matches);
  const [challenge, setChallenge] = useState<{
    email: string;
    methods: string[];
    initialEmailSend?: Promise<void>;
  }>();
  const sendEmail = useSendTwoFactorEmail();
  // A successful session can retry its navigation without repeating sign-in.
  async function continueToPage() {
    await openNextPage({ href: getSafeReturnPath(returnTo) });
  }
  // The two-factor step shows its own completed result, which replaces this page's heading too.
  const [hasVerifiedTwoFactor, setHasVerifiedTwoFactor] = useState(false);
  async function continueAfterTwoFactor() {
    setHasVerifiedTwoFactor(true);
    await continueToPage();
  }
  // Each method's completed authentication replaces the form with navigation-only recovery.
  function completeWith(method: NonNullable<typeof completedMethod>) {
    return async () => {
      if (!isMounted.current) {
        return;
      }
      // The session is acknowledged, so a failed navigation stays out of the form's feedback:
      // CompletedAction owns its recovery and never sends the credentials again.
      feedback.reset(form.state.values);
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
  // Wrong credentials need a correction, not a support reference.
  const failureProps =
    signIn.error instanceof TenonRemoteException &&
    signIn.error.code === TENON_ERRORS.INVALID_EMAIL_OR_PASSWORD.code
      ? { message: getErrorMessage(signIn.error, t, "write") }
      : { error };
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
    if (isDemoMode()) {
      return;
    }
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
  const form = useTenonForm({
    defaultValues: isDemo ? DEMO_CREDENTIALS : { email: "", password: "" },
    validationLogic: revalidateLogic(),
    validators: { onDynamic: signInFormSchema },
    // A refused or unconfirmed sign-in rejects into this attempt; the page's message presents it
    // from the mutation, which also keeps it for the passkey methods.
    onSubmit: async ({ value }) => {
      if (hasCompleted || isLocked || passkeySignIn.isPending) {
        return;
      }
      clearSettledFailures();
      const result = await signIn.mutateAsync(value);
      if (!isMounted.current || !result) {
        return;
      }
      form.setFieldValue("password", "");
      const methods = result.twoFactorMethods;
      const initialEmailSend =
        !methods.includes("totp") && methods.includes("otp") ? sendEmail.mutateAsync() : undefined;
      void initialEmailSend?.catch(() => undefined);
      setChallenge({ email: value.email, methods, initialEmailSend });
    },
  });
  const feedback = useTenonFormFeedback(form);
  // Names passkeys only when this browser shows the passkey button.
  const standardDescription = isPasskeyAvailable
    ? "signIn.descriptionWithPasskey"
    : "signIn.description";
  const signInDescription = isDemo ? "signIn.demoDescription" : standardDescription;

  return (
    <>
      <DocumentTitle page={t("signIn.title")} />
      {!hasCompleted && !hasVerifiedTwoFactor && (
        <CardHeader>
          <h1 className="page-heading text-2xl font-semibold">{t("signIn.title")}</h1>
          <CardDescription>
            {t(challenge ? "twoFactor.description" : signInDescription)}
          </CardDescription>
        </CardHeader>
      )}
      <CardContent>
        {completion && (
          <CompletedAction
            title={t("signIn.completed")}
            steps={[
              t(
                completedMethod === "password"
                  ? "completedSteps.passwordVerified"
                  : "completedSteps.passkeyVerified",
              ),
              t("completedSteps.sessionStarted"),
            ]}
            description={t("navigation.openingPage")}
            failedDescription={t("navigation.pageNotOpened")}
            isPending={completion.isPending}
            onContinue={continueToPage}
          />
        )}
        {!hasCompleted && challenge && (
          <SignInTwoFactor
            email={challenge.email}
            methods={challenge.methods}
            initialEmailSend={challenge.initialEmailSend}
            onContinue={continueAfterTwoFactor}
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
              {...failureProps}
            >
              {reason && t(REASON_KEYS[reason])}
            </FormMessage>
            <TenonForm
              form={form}
              size="xl"
              autoComplete={isDemo ? "off" : undefined}
              layout="vertical"
              disabled={isPending}
              isPresentedFailure={() => true}
            >
              <FieldGroup>
                <form.Input
                  name="email"
                  type="email"
                  label={t("common:fields.email")}
                  required
                  autoComplete={isDemo ? "off" : "username webauthn"}
                  autoFocus={isFinePointer}
                  placeholder={emailPlaceholder}
                  slotProps={{
                    control: {
                      autoCapitalize: "none",
                      autoCorrect: "off",
                      spellCheck: false,
                      inputMode: "email",
                      enterKeyHint: "next",
                    },
                  }}
                />
                <form.Input
                  name="password"
                  type="password"
                  label={t("common:fields.password")}
                  required
                  autoComplete={isDemo ? "off" : "current-password"}
                  placeholder={passwordPlaceholder}
                  labelAction={
                    <div className="flex min-h-5 items-center text-sm pointer-coarse:min-h-11">
                      {(isDemo || capability.data?.canResetPassword) && (
                        <Link
                          to="/forgot-password"
                          className="inline-flex items-center font-medium text-tn-brand-solid underline-offset-4 hover:underline pointer-coarse:min-h-11"
                        >
                          {t("signIn.forgotPassword")}
                        </Link>
                      )}
                    </div>
                  }
                  slotProps={{ control: { enterKeyHint: "go" } }}
                />
                {!isDemo && capability.data && !capability.data.canResetPassword && (
                  <p className="text-sm text-muted-foreground">
                    {t("signIn.contactAdministrator")}
                  </p>
                )}
                {!isDemo && capability.isError && getErrorMessage(capability.error, t) && (
                  <ReadErrorAlert
                    error={capability.error}
                    message={
                      capability.data
                        ? t("common:errors.backgroundRefresh")
                        : getErrorMessage(capability.error, t)
                    }
                    onRetry={() => void capability.refetch()}
                  />
                )}
                <form.Submit disabled={isLocked} className="w-full">
                  {t("signIn.submit")}
                </form.Submit>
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
                      data-form-action=""
                      disabled={isLocked || isPending}
                      focusableWhenDisabled
                      aria-busy={passkeySignIn.isPending}
                      className="w-full"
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
              </FieldGroup>
            </TenonForm>
          </>
        )}
      </CardContent>
    </>
  );
}
