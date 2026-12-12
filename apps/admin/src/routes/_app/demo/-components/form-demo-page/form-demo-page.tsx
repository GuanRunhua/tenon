import type { ParseKeys } from "i18next";
import { useState } from "react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { PageContainer } from "#/components/layout/page-container/page-container.tsx";
import type { TenonFormConfig } from "#/components/tenon/tenon-form/hooks/use-tenon-form-config.ts";
import { FormConfigPanel } from "#/routes/_app/demo/-components/form-config-panel/form-config-panel.tsx";
import type { DemoFieldSettings } from "#/routes/_app/demo/-components/form-config-panel/form-config-panel.tsx";

type FormDemoPageProps = {
  title: ParseKeys<"common">;
  fieldSettings?: DemoFieldSettings;
  actions?: ReactNode;
  children: (config: TenonFormConfig) => ReactNode;
};

// Each routed page owns one presentation, shared only by the examples currently on that page.
export function FormDemoPage({ title, fieldSettings, actions, children }: FormDemoPageProps) {
  const { t } = useTranslation(["common"]);
  const [config, setConfig] = useState<TenonFormConfig>({
    layout: "vertical",
    readOnly: false,
    disabled: false,
  });
  return (
    <PageContainer
      header={{
        title: t(title),
        sticky: true,
        actions: (
          <>
            {actions}
            <FormConfigPanel config={config} onChange={setConfig} fieldSettings={fieldSettings} />
          </>
        ),
      }}
    >
      {children(config)}
    </PageContainer>
  );
}
