import { RiInputField } from "@remixicon/react";
import { createFileRoute } from "@tanstack/react-router";

import { BasicInputsDemo } from "#/routes/_app/demo/-components/basic-inputs-demo/basic-inputs-demo.tsx";
import { FormDemoPage } from "#/routes/_app/demo/-components/form-demo-page/form-demo-page.tsx";

const TITLE = "navigation.inputDemo";

export const Route = createFileRoute("/_app/demo/forms/input")({
  staticData: { title: TITLE, ns: ["demo"], nav: { icon: RiInputField, group: "demo", order: 0 } },
  component: InputDemoPage,
});

// Keep basic controls in one model so their layout and validation can be compared.
function InputDemoPage() {
  return (
    <FormDemoPage title={TITLE} fieldSettings="choice-groups">
      {(config) => <BasicInputsDemo config={config} />}
    </FormDemoPage>
  );
}
