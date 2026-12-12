import { RiDropdownList } from "@remixicon/react";
import { createFileRoute } from "@tanstack/react-router";

import { AutoCompleteDemo } from "#/routes/_app/demo/-components/autocomplete-demo/autocomplete-demo.tsx";
import { FormDemoPage } from "#/routes/_app/demo/-components/form-demo-page/form-demo-page.tsx";
import { SelectDemo } from "#/routes/_app/demo/-components/select-demo/select-demo.tsx";

const TITLE = "navigation.selectDemo";

export const Route = createFileRoute("/_app/demo/forms/select")({
  staticData: {
    title: TITLE,
    ns: ["demo"],
    nav: { icon: RiDropdownList, group: "demo", order: 1 },
  },
  component: SelectDemoPage,
});

// Compare option selection with free-text completion under the same form settings.
function SelectDemoPage() {
  return (
    <FormDemoPage title={TITLE} fieldSettings="select">
      {(config) => (
        <div className="@container">
          <div className="grid grid-cols-1 items-start gap-5 @[56rem]:grid-cols-2">
            <div id="select">
              <SelectDemo config={config} />
            </div>
            <div id="autocomplete">
              <AutoCompleteDemo config={config} />
            </div>
          </div>
        </div>
      )}
    </FormDemoPage>
  );
}
