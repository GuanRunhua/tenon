import type { ParseKeys } from "i18next";
import { useState } from "react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { PageContainer } from "#/components/layout/page-container/page-container.tsx";
import type { TenonFormConfig } from "#/components/tenon/tenon-form/hooks/use-tenon-form-config.ts";
import { FormConfigPanel } from "#/routes/_app/demo/-components/form-config-panel/form-config-panel.tsx";

type FormDemoPageProps = {
  title: ParseKeys<"common">;
  actions?: ReactNode;
  children: (config: TenonFormConfig) => ReactNode;
};

// Each routed page owns one presentation, shared only by the examples currently on that page.
export function FormDemoPage({ title, actions, children }: FormDemoPageProps) {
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
            <FormConfigPanel
              config={config}
              onChange={setConfig}
              hasCascaderSettings={title === "navigation.cascaderDemo"}
              hasUploadSettings={title === "navigation.tagsDemo"}
              hasRadioSettings={title === "navigation.inputDemo"}
              hasCheckboxGroupSettings={title === "navigation.inputDemo"}
              hasSelectSettings={
                title === "navigation.selectDemo" || title === "navigation.dependenciesDemo"
              }
            />
          </>
        ),
      }}
    >
      {children(config)}
    </PageContainer>
  );
}
