import { RiListView } from "@remixicon/react";
import { createFileRoute } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";

import { PageContainer } from "#/components/layout/page-container/page-container.tsx";
import { DescriptionsDemo } from "#/routes/_app/demo/-components/descriptions-demo/descriptions-demo.tsx";

const TITLE = "navigation.descriptionsDemo";

export const Route = createFileRoute("/_app/demo/display/descriptions")({
  staticData: { title: TITLE, ns: ["demo"], nav: { icon: RiListView, group: "demo", order: 0 } },
  component: DescriptionsDemoPage,
});

// Compare descriptions across container widths and in a detail sheet.
function DescriptionsDemoPage() {
  const { t } = useTranslation(["common", "demo"]);
  return (
    <PageContainer header={{ title: t(TITLE), sticky: true }}>
      <DescriptionsDemo />
    </PageContainer>
  );
}
