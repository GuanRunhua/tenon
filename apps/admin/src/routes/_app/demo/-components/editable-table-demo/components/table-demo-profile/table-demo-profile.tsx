import { revalidateLogic, useSelector } from "@tanstack/react-form";
import { useQueryClient } from "@tanstack/react-query";
import { useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { z } from "zod";
import { useStore } from "zustand";

import { useTenonFormFeedback } from "#/components/tenon/tenon-form/hooks/use-tenon-form-feedback.ts";
import { useTenonFormFields } from "#/components/tenon/tenon-form/hooks/use-tenon-form-fields.tsx";
import { useTenonForm } from "#/components/tenon/tenon-form/hooks/use-tenon-form.ts";
import { TenonForm } from "#/components/tenon/tenon-form/tenon-form.tsx";
import { Button } from "#/components/ui/button.tsx";
import {
  usePageGuardIsSealed,
  usePageGuardOwner,
  usePageGuardScope,
} from "#/hooks/use-page-guard.ts";
import { getCachedAccount } from "#/lib/apis/account/utils/cached-account.util.ts";
import type { PageGuardOwner } from "#/lib/types/page-guard.types.ts";

import type { TableDemoFixture } from "../../types/table-demo.types.ts";

const PROFILE_SCHEMA = z.object({ name: z.string().min(1).max(64) });

// This ordinary native Form is its own shared guard owner, independent of the two row sessions.
export function TableDemoProfile({ fixture }: { fixture: TableDemoFixture }) {
  const { t } = useTranslation(["demo", "common"]);
  const queryClient = useQueryClient();
  const page = usePageGuardScope();
  const baseline = useStore(fixture.store, (state) => state.profileName);
  const sealed = usePageGuardIsSealed();
  const interactionRevision = useRef(0);
  const label = useRef(t("tableDemo.profile.title"));
  useLayoutEffect(() => {
    label.current = t("tableDemo.profile.title");
  }, [t]);
  const form = useTenonForm({
    defaultValues: { name: baseline },
    onSubmitMeta: undefined,
    validationLogic: revalidateLogic(),
    validators: { onDynamic: PROFILE_SCHEMA },
    onSubmit: async ({ value }) => {
      await fixture.writeProfile(value.name);
      feedback.reset(value);
    },
  });
  const feedback = useTenonFormFeedback(form);
  const { TenonFormInput } = useTenonFormFields(form);
  const pending = useSelector(form.store, (state) => state.isSubmitting);
  const unchanged = useSelector(form.store, (state) => state.isDefaultValue);
  const [owner] = useState<PageGuardOwner>(() => {
    let previous = form.store.get().values;
    let revision = 0;
    return {
      get name() {
        return label.current;
      },
      read: () => {
        const native = form.store.get();
        const hasSession = getCachedAccount(queryClient) !== undefined;
        if (native.values !== previous) {
          previous = native.values;
          revision++;
        }
        return {
          session: form.store,
          revision,
          interactionRevision: interactionRevision.current,
          isDirty: hasSession && !native.isDefaultValue,
          isPending: hasSession && native.isSubmitting,
        };
      },
      discard: () => feedback.reset(),
    };
  });
  usePageGuardOwner(owner);
  return (
    <section className="rounded-xl border bg-card p-5 sm:p-6">
      <h2 className="text-lg font-semibold">{t("tableDemo.profile.title")}</h2>
      <p className="mt-1 text-sm text-muted-foreground">{t("tableDemo.profile.description")}</p>
      <TenonForm
        form={form}
        layout="vertical"
        className="mt-5 max-w-md"
        onInputCapture={(event) => {
          if (page.isSealed() || form.store.get().isSubmitting) {
            event.preventDefault();
            event.stopPropagation();
            return;
          }
          interactionRevision.current++;
        }}
        onSubmitCapture={(event) => {
          if (page.isSealed() || form.store.get().isSubmitting || form.store.get().isDefaultValue) {
            event.preventDefault();
            event.stopPropagation();
          }
        }}
      >
        <fieldset disabled={pending || sealed} className="grid gap-4">
          <TenonFormInput name="name" label={t("tableDemo.profile.name")} required />
          <div>
            <Button type="submit" disabled={pending || sealed || unchanged}>
              {t("tableDemo.profile.save")}
            </Button>
          </div>
        </fieldset>
      </TenonForm>
    </section>
  );
}
