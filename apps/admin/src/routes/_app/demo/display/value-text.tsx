import { RiText } from "@remixicon/react";
import { createFileRoute } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";

import { PageContainer } from "#/components/layout/page-container/page-container.tsx";
import { ValueTextDemo } from "#/routes/_app/demo/-components/value-text-demo/value-text-demo.tsx";

const TITLE = "navigation.valueTextDemo";

export const Route = createFileRoute("/_app/demo/display/value-text")({
  staticData: { title: TITLE, ns: ["demo"], nav: { icon: RiText, group: "demo", order: 1 } },
  component: ValueTextDemoPage,
});

// Group formatting, copy and reveal examples so each can be tried independently.
function ValueTextDemoPage() {
  const { t } = useTranslation(["common", "demo"]);
  return (
    <PageContainer header={{ title: t(TITLE), sticky: true }}>
      <ValueTextDemo />
    </PageContainer>
  );
}
