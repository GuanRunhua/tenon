import { RiPriceTag3Line } from "@remixicon/react";
import { createFileRoute } from "@tanstack/react-router";

import { FormDemoPage } from "#/routes/_app/demo/-components/form-demo-page/form-demo-page.tsx";
import { TagInputDemo } from "#/routes/_app/demo/-components/tag-input-demo/tag-input-demo.tsx";
import { UploadDemo } from "#/routes/_app/demo/-components/upload-demo/upload-demo.tsx";

const TITLE = "navigation.tagsDemo";

export const Route = createFileRoute("/_app/demo/forms/tags")({
  staticData: {
    title: TITLE,
    ns: ["demo"],
    nav: { icon: RiPriceTag3Line, group: "demo", order: 4 },
  },
  component: TagsDemoPage,
});

// Keep tags and attachments side by side while each owns its own draft and result.
function TagsDemoPage() {
  return (
    <FormDemoPage title={TITLE} fieldSettings="upload">
      {(config) => (
        <div className="@container">
          <div className="grid grid-cols-1 items-start gap-5 @[56rem]:grid-cols-2">
            <div id="tags">
              <TagInputDemo config={config} />
            </div>
            <div id="upload">
              <UploadDemo config={config} />
            </div>
          </div>
        </div>
      )}
    </FormDemoPage>
  );
}
