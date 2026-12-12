import { RiListCheck3 } from "@remixicon/react";
import { createFileRoute } from "@tanstack/react-router";

import { FormDemoPage } from "#/routes/_app/demo/-components/form-demo-page/form-demo-page.tsx";
import { StepsFormDemo } from "#/routes/_app/demo/-components/steps-form-demo/steps-form-demo.tsx";

const TITLE = "navigation.stepsDemo";

export const Route = createFileRoute("/_app/demo/advanced-forms/steps")({
  staticData: { title: TITLE, ns: ["demo"], nav: { icon: RiListCheck3, group: "demo", order: 3 } },
  component: StepsDemoPage,
});

// Let the wizard own step navigation, validation and submission in one example.
function StepsDemoPage() {
  return <FormDemoPage title={TITLE}>{(config) => <StepsFormDemo config={config} />}</FormDemoPage>;
}
