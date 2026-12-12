import { RiLinksLine } from "@remixicon/react";
import { createFileRoute } from "@tanstack/react-router";

import { FieldDependenciesDemo } from "#/routes/_app/demo/-components/field-dependencies-demo/field-dependencies-demo.tsx";
import { FormDemoPage } from "#/routes/_app/demo/-components/form-demo-page/form-demo-page.tsx";

const TITLE = "navigation.dependenciesDemo";

export const Route = createFileRoute("/_app/demo/advanced-forms/dependencies")({
  staticData: { title: TITLE, ns: ["demo"], nav: { icon: RiLinksLine, group: "demo", order: 1 } },
  component: DependenciesDemoPage,
});

// Compare field dependencies without swapping out the forms that own them.
function DependenciesDemoPage() {
  return (
    <FormDemoPage title={TITLE} fieldSettings="select">
      {(config) => <FieldDependenciesDemo config={config} />}
    </FormDemoPage>
  );
}
