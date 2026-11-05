import { RiListOrdered2 } from "@remixicon/react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";

import { PageContainer } from "#/components/layout/page-container/page-container.tsx";
import { Button } from "#/components/ui/button.tsx";
import { useCloseShownPage } from "#/hooks/use-page-tabs.ts";

import { ProjectWizard } from "./-components/project-wizard/project-wizard.tsx";

export const Route = createFileRoute("/_app/demo/templates/wizard")({
  staticData: {
    title: "navigation.wizardTemplate",
    ns: ["demo"],
    nav: { icon: RiListOrdered2, group: "demo", order: 2 },
  },
  component: WizardTemplatePage,
});

// The step-wizard template on a sample project. Cancel abandons the wizard: while page tabs show,
// it closes the wizard's tab, and the named close prompt asks for unsaved input; without them it
// returns to the detail template, and the page guard asks.
function WizardTemplatePage() {
  const { t } = useTranslation(["demo"]);
  const navigate = useNavigate();
  const closeShownPage = useCloseShownPage();
  return (
    <PageContainer
      header={{
        title: t("templatesDemo.wizard.title"),
        description: t("templatesDemo.wizard.description"),
        actions: (
          <Button
            type="button"
            variant="outline"
            onClick={() =>
              closeShownPage(() => {
                void navigate({ to: "/demo/templates/detail" });
              })
            }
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
