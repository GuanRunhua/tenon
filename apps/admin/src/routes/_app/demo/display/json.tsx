import { RiCodeBoxLine } from "@remixicon/react";
import { createFileRoute } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";

import { PageContainer } from "#/components/layout/page-container/page-container.tsx";
import { JsonViewerDemo } from "#/routes/_app/demo/-components/json-viewer-demo/json-viewer-demo.tsx";

const TITLE = "navigation.jsonDemo";

export const Route = createFileRoute("/_app/demo/display/json")({
  staticData: { title: TITLE, ns: ["demo"], nav: { icon: RiCodeBoxLine, group: "demo", order: 3 } },
  component: JsonDemoPage,
});

// Use the JSON viewer as the example, including raw text and request logs.
function JsonDemoPage() {
  const { t } = useTranslation(["common", "demo"]);
  return (
    <PageContainer header={{ title: t(TITLE), sticky: true }}>
      <JsonViewerDemo />
    </PageContainer>
  );
}
