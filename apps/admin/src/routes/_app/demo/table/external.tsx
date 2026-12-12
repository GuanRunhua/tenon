import { RiRefreshLine } from "@remixicon/react";
import { createFileRoute } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";

import { EditableTableDemo } from "#/routes/_app/demo/-components/editable-table-demo/editable-table-demo.tsx";
import { tableDemoSearchSchema } from "#/routes/_app/demo/-components/editable-table-demo/schemas/table-demo.schema.ts";

const TITLE = "navigation.externalDemo";

export const Route = createFileRoute("/_app/demo/table/external")({
  validateSearch: tableDemoSearchSchema,
  staticData: { title: TITLE, ns: ["demo"], nav: { icon: RiRefreshLine, group: "demo", order: 1 } },
  component: ExternalDemoPage,
});

// Keep simulated external mutations on their own route with URL-backed list state.
function ExternalDemoPage() {
  const { t } = useTranslation(["common", "demo"]);
  return <EditableTableDemo title={t(TITLE)} view="external" />;
}
