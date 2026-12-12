import { RiEditLine } from "@remixicon/react";
import { createFileRoute } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";

import { EditableTableDemo } from "#/routes/_app/demo/-components/editable-table-demo/editable-table-demo.tsx";
import { tableDemoSearchSchema } from "#/routes/_app/demo/-components/editable-table-demo/schemas/table-demo.schema.ts";

const TITLE = "navigation.rowDemo";

export const Route = createFileRoute("/_app/demo/table/row")({
  validateSearch: tableDemoSearchSchema,
  staticData: { title: TITLE, ns: ["demo"], nav: { icon: RiEditLine, group: "demo", order: 0 } },
  component: RowDemoPage,
});

// Lead with the editable records while list filters remain in the URL.
function RowDemoPage() {
  const { t } = useTranslation(["common", "demo"]);
  return <EditableTableDemo title={t(TITLE)} view="row" />;
}
