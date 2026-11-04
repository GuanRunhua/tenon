import { useId, useState } from "react";
import { useTranslation } from "react-i18next";

import { Switch } from "#/components/ui/switch.tsx";

const NOTIFICATIONS = ["orders", "weekly", "stock"] as const;

// Each switch applies on its own, so these are direct controls rather than a form.
export function WorkspaceNotifications() {
  const { t } = useTranslation(["demo"]);
  const id = useId();
  const [enabled, setEnabled] = useState<Record<(typeof NOTIFICATIONS)[number], boolean>>({
    orders: true,
    weekly: false,
    stock: true,
  });
  return (
    <>
      <h2 className="text-lg font-semibold">{t("templatesDemo.settings.notifications.label")}</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        {t("templatesDemo.settings.notifications.description")}
      </p>
      <ul className="mt-6 divide-y border-y">
        {NOTIFICATIONS.map((key) => (
          <li key={key} className="flex items-start justify-between gap-4 py-4">
            <div className="min-w-0 text-sm">
              <p id={`${id}-${key}`} className="font-medium">
                {t(`templatesDemo.settings.notifications.${key}.title`)}
              </p>
              <p id={`${id}-${key}-description`} className="mt-0.5 text-muted-foreground">
                {t(`templatesDemo.settings.notifications.${key}.description`)}
              </p>
            </div>
            <Switch
              checked={enabled[key]}
              onCheckedChange={(checked) =>
                setEnabled((previous) => ({ ...previous, [key]: checked }))
              }
              aria-labelledby={`${id}-${key}`}
              aria-describedby={`${id}-${key}-description`}
            />
          </li>
        ))}
      </ul>
    </>
  );
}
