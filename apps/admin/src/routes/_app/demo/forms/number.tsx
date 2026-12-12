import { RiEqualizerLine } from "@remixicon/react";
import { createFileRoute } from "@tanstack/react-router";

import { FormDemoPage } from "#/routes/_app/demo/-components/form-demo-page/form-demo-page.tsx";
import { NumberInputDemo } from "#/routes/_app/demo/-components/number-input-demo/number-input-demo.tsx";
import { SliderDemo } from "#/routes/_app/demo/-components/slider-demo/slider-demo.tsx";

const TITLE = "navigation.numberDemo";

export const Route = createFileRoute("/_app/demo/forms/number")({
  staticData: {
    title: TITLE,
    ns: ["demo"],
    nav: { icon: RiEqualizerLine, group: "demo", order: 2 },
  },
  component: NumberDemoPage,
});

// Compare typed numbers and sliders while keeping their submitted values independent.
function NumberDemoPage() {
  return (
    <FormDemoPage title={TITLE}>
      {(config) => (
        <div className="@container">
          <div className="grid grid-cols-1 items-start gap-5 @[56rem]:grid-cols-2">
            <div id="number">
              <NumberInputDemo config={config} />
            </div>
            <div id="slider">
              <SliderDemo config={config} />
            </div>
          </div>
        </div>
      )}
    </FormDemoPage>
  );
}
