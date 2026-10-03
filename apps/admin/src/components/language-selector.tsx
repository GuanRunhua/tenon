import { Select } from "@base-ui/react/select";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { useId, useRef } from "react";
import { useTranslation } from "react-i18next";

import { orpcQuery } from "#/lib/instances/orpc.instance.ts";
import { applyLocale } from "#/lib/utils/locale.util.ts";
import { getRpcErrorKey } from "#/lib/utils/rpc-error.util.ts";
import { Route } from "#/routes/_app.tsx";
import { localeSchema } from "@tenon/contracts";

export function LanguageSelector() {
  const { t, i18n } = useTranslation();
  const { me } = Route.useRouteContext();
  const router = useRouter();
  const queryClient = useQueryClient();
  const labelId = useId();
  const isChanging = useRef(false);
  const mutation = useMutation(
    orpcQuery.account.updateLocale.mutationOptions({
      onSuccess: async (account) => {
        // A static account query does not refetch on invalidation; replace it before rerunning layout.
        queryClient.setQueryData(orpcQuery.account.me.queryKey(), account);
        await router.invalidate();
      },
    }),
  );
  const items = [
    { value: "en", label: t("language.english") },
    { value: "zh-CN", label: t("language.chinese") },
  ];

  async function changeLocale(value: unknown) {
    const parsed = localeSchema.safeParse(value);
    if (!parsed.success || parsed.data === i18n.language || isChanging.current) {
      return;
    }
    isChanging.current = true;
    try {
      if (me) {
        await mutation.mutateAsync({ locale: parsed.data });
      } else {
        await applyLocale(i18n, parsed.data);
      }
    } catch {
      // The mutation error is rendered below; keep the current language until a save succeeds.
    } finally {
      isChanging.current = false;
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-3 text-sm">
      <span id={labelId}>{t("language.label")}</span>
      <Select.Root
        items={items}
        value={i18n.language}
        onValueChange={(value) => void changeLocale(value)}
        disabled={mutation.isPending}
      >
        <Select.Trigger
          aria-labelledby={labelId}
          className="inline-flex h-9 min-w-32 items-center justify-between gap-3 rounded-md border border-input bg-background px-3 focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
        >
          <Select.Value />
          <Select.Icon aria-hidden="true">⌄</Select.Icon>
        </Select.Trigger>
        <Select.Portal>
          <Select.Positioner sideOffset={4} className="z-50">
            <Select.Popup className="min-w-[var(--anchor-width)] rounded-md border border-border bg-popover p-1 text-popover-foreground shadow-md">
              <Select.List>
                {items.map((item) => (
                  <Select.Item
                    key={item.value}
                    value={item.value}
                    className="flex cursor-default items-center rounded-sm px-3 py-2 outline-none data-highlighted:bg-accent"
                  >
                    <Select.ItemText>{item.label}</Select.ItemText>
                  </Select.Item>
                ))}
              </Select.List>
            </Select.Popup>
          </Select.Positioner>
        </Select.Portal>
      </Select.Root>
      {mutation.isPending && <output>{t("language.saving")}</output>}
      {mutation.isError && <p role="alert">{t(getRpcErrorKey(mutation.error))}</p>}
    </div>
  );
}
