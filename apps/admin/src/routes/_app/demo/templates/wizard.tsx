import { RiListOrdered2 } from "@remixicon/react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";

import { PageContainer } from "#/components/layout/page-container/page-container.tsx";
import { Button } from "#/components/ui/button.tsx";

import { ProjectWizard } from "./-components/project-wizard/project-wizard.tsx";

export const Route = createFileRoute("/_app/demo/templates/wizard")({
  staticData: {
    title: "navigation.wizardTemplate",
    ns: ["demo"],
    nav: { icon: RiListOrdered2, group: "demo", order: 2 },
  },
  component: WizardTemplatePage,
});

// The step-wizard template on a sample project. Cancel is ordinary navigation, so the page guard
// confirms it like any other departure while the wizard holds unsaved input.
function WizardTemplatePage() {
  const { t } = useTranslation(["demo"]);
  return (
    <PageContainer
      header={{
        title: t("templatesDemo.wizard.title"),
        description: t("templatesDemo.wizard.description"),
        actions: (
          <Button
            type="button"
            variant="outline"
            nativeButton={false}
            render={<Link to="/demo/templates/detail" />}
          >
            {t("templatesDemo.wizard.cancel")}
          </Button>
        ),
      }}
    >
      <ProjectWizard />
    </PageContainer>
  );
}
