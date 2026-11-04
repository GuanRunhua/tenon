import { useTranslation } from "react-i18next";

import { TenonDescriptions } from "#/components/tenon/tenon-descriptions/tenon-descriptions.tsx";
import { Button } from "#/components/ui/button.tsx";
import { message } from "#/lib/instances/message.instance.ts";

type SecurityFacts = { methods: string; session: string; allowedIps: string | null };

// A read-only section: its facts in TenonDescriptions, changed through its own flow.
export function WorkspaceSecurity() {
  const { t } = useTranslation(["demo"]);
  const facts: SecurityFacts = {
    methods: t("templatesDemo.settings.security.methodsValue"),
    session: t("templatesDemo.settings.security.sessionValue"),
    allowedIps: null,
  };
  return (
    <>
      <h2 className="text-lg font-semibold">{t("templatesDemo.settings.security.label")}</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        {t("templatesDemo.settings.security.description")}
      </p>
      <TenonDescriptions
        className="mt-6"
        data={facts}
        items={[
          { key: "methods", label: t("templatesDemo.settings.security.methods") },
          { key: "session", label: t("templatesDemo.settings.security.session") },
          { key: "allowedIps", label: t("templatesDemo.settings.security.allowedIps") },
        ]}
      />
      <div className="mt-6 flex justify-end">
        <Button
          type="button"
          variant="outline"
          onClick={() => message.info(t("templatesDemo.settings.security.changeNote"))}
        >
          {t("templatesDemo.settings.security.change")}
        </Button>
      </div>
    </>
  );
}
