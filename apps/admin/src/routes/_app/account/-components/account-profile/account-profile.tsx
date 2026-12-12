import { revalidateLogic, useSelector } from "@tanstack/react-form";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { z } from "zod";

import { FormMessage } from "#/components/form/form-message/form-message.tsx";
import { useTenonFormFeedback } from "#/components/tenon/tenon-form/hooks/use-tenon-form-feedback.ts";
import { useTenonForm } from "#/components/tenon/tenon-form/hooks/use-tenon-form.ts";
import { TenonForm } from "#/components/tenon/tenon-form/tenon-form.tsx";
import { TenonValue } from "#/components/tenon/tenon-value/tenon-value.tsx";
import { Button } from "#/components/ui/button.tsx";
import { useCurrentAccount } from "#/hooks/use-current-account.ts";
import {
  usePageGuardIsSealed,
  usePageGuardOwner,
  usePageGuardScope,
} from "#/hooks/use-page-guard.ts";
import { getCachedAccount } from "#/lib/apis/account/me.api.ts";
import { useUpdateProfile } from "#/lib/apis/account/update-profile.api.ts";
import type { PageGuardOwner } from "#/lib/types/page-guard.types.ts";
import { isDemoMode } from "#/lib/utils/demo-mode.util.ts";
import { updateProfileInputSchema } from "@tenon/contracts/schemas";

// The read-only email joins the model for display; only the name is sent.
const profileFormSchema = updateProfileInputSchema.extend({ email: z.string() });

// The mounted form owns its draft; presentation and preference replies never reinitialize it.
export function AccountProfile({ isCompact }: { isCompact: boolean }) {
  const { t } = useTranslation(["account", "common"]);
  const { account } = useCurrentAccount();
  const queryClient = useQueryClient();
  const scope = usePageGuardScope();
  const isSealed = usePageGuardIsSealed();
  const update = useUpdateProfile();
  const [isSaved, setIsSaved] = useState(false);
  const revision = useRef(0);
  const interactionRevision = useRef(0);
  const [session] = useState(() => ({}));
  const form = useTenonForm({
    defaultValues: { name: account?.name ?? "", email: account?.email ?? "" },
    validationLogic: revalidateLogic(),
    validators: { onDynamic: profileFormSchema },
    listeners: {
      onChange: () => {
        setIsSaved(false);
      },
    },
    onSubmit: async ({ value, idempotencyKey }) => {
      // Shared feedback owns failures and retains this action's key for an unconfirmed retry.
      const acknowledged = await update.mutateAsync({ name: value.name }, idempotencyKey);
      // The acknowledged account is already cached. The saved state comes first, and the draft
      // reset retires this attempt, so nothing after the acknowledgement reaches write feedback
      // or writes again.
      setIsSaved(true);
      feedback.reset({ name: acknowledged.name, email: acknowledged.email });
    },
  });
  const feedback = useTenonFormFeedback(form);
  const isDirty = useSelector(form.store, (state) => state.isDirty);
  const isSubmitting = useSelector(form.store, (state) => state.isSubmitting);
  useLayoutEffect(() => {
    let previous = form.state.values;
    const subscription = form.store.subscribe((state) => {
      if (state.values !== previous) {
        previous = state.values;
        revision.current++;
      }
    });
    return () => subscription.unsubscribe();
  }, [form]);
  const { reset } = feedback;
  const profileName = useRef(t("sections.profile"));
  useLayoutEffect(() => {
    profileName.current = t("sections.profile");
  }, [t]);
  // Compact changes affect departure eligibility; locale preparation changes only the label.
  const owner = useMemo<PageGuardOwner>(
    () => ({
      get name() {
        return profileName.current;
      },
      read: () => {
        // A session end removes the account before its page load and retires dirty protection.
        const isActive = getCachedAccount(queryClient) !== undefined;
        return {
          session,
          revision: revision.current,
          interactionRevision: interactionRevision.current,
          isDirty: isActive && form.state.isDirty,
          isPending: isActive && form.state.isSubmitting,
        };
      },
      affects: (target) => {
        if (target.kind !== "navigation") {
          return true;
        }
        const { current, next } = target;
        if (next.pathname !== current.pathname) {
          return true;
        }
        const currentSection =
          current.routeId === "/_app/account/" ? current.search.section : undefined;
        const nextSection = next.routeId === "/_app/account/" ? next.search.section : undefined;
        return (
          (nextSection ?? "profile") !== "profile" ||
          (isCompact && currentSection === "profile" && nextSection === undefined)
        );
      },
      discard: () => {
        const cached = getCachedAccount(queryClient);
        reset({ name: cached?.name ?? "", email: cached?.email ?? "" });
      },
    }),
    [form, isCompact, queryClient, reset, session],
  );
  usePageGuardOwner(owner);
  const currentName = account?.name;
  const currentEmail = account?.email;
  useEffect(() => {
    if (
      currentName !== undefined &&
      currentEmail !== undefined &&
      !form.state.isDirty &&
      !form.state.isSubmitting
    ) {
      form.reset({ name: currentName, email: currentEmail });
    }
  }, [currentName, currentEmail, form]);
  return (
    <>
      <h2 className="text-lg font-semibold">{t("sections.profile")}</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        {t(isDemoMode() ? "profile.demoDescription" : "profile.description")}
      </p>
      <TenonForm
        form={form}
        layout="vertical"
        disabled={isSealed || isSubmitting}
        // The message below the fields presents form-level failures, so the summary leaves them out.
        isPresentedFailure={() => true}
        className="mt-6"
        onInputCapture={(event) => {
          if (scope.isSealed() || form.state.isSubmitting) {
            event.preventDefault();
            event.stopPropagation();
            return;
          }
          interactionRevision.current++;
        }}
        onSubmitCapture={(event) => {
          if (scope.isSealed() || form.state.isSubmitting) {
            event.preventDefault();
            event.stopPropagation();
          }
        }}
      >
        <div className="grid items-start gap-5 sm:grid-cols-2">
          <form.Input name="name" label={t("common:fields.name")} required autoComplete="name" />
          <form.Input
            name="email"
            label={t("common:fields.email")}
            readOnly
            description={t("profile.emailDescription")}
          />
        </div>
        <FormMessage tone="error" error={feedback.formErrors[0]} recovery={false} />
        <div className="mt-8 flex flex-wrap items-center justify-between gap-4 border-t pt-5">
          <p className="text-sm text-muted-foreground">
            {t("profile.lastSignIn")}:{" "}
            <TenonValue
              value={account?.lastSignInAt}
              valueType={{ type: "dateTime", relative: true }}
              empty={t("profile.never")}
            />
          </p>
          <div className="flex items-center gap-3">
            {isSaved && (
              <span role="status" className="text-sm text-muted-foreground">
                {t("profile.saved")}
              </span>
            )}
            <form.Submit disabled={!isDirty}>{t("common:actions.save")}</form.Submit>
            {isDemoMode() && (
              <Button
                type="reset"
                variant="outline"
                disabled={!isDirty || isSubmitting || isSealed}
                focusableWhenDisabled
              >
                {t("common:form.overlay.reset")}
              </Button>
            )}
          </div>
        </div>
      </TenonForm>
    </>
  );
}
