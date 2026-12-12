import { RiFileCopyLine } from "@remixicon/react";
import { createFileRoute } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";

import { EditableTableDemo } from "#/routes/_app/demo/-components/editable-table-demo/editable-table-demo.tsx";

const TITLE = "navigation.multipleDemo";

export const Route = createFileRoute("/_app/demo/table/multiple")({
  staticData: {
    title: TITLE,
    ns: ["demo"],
    nav: { icon: RiFileCopyLine, group: "demo", order: 2 },
  },
  component: MultipleDemoPage,
});

// Mount the two tables and profile together so one departure exercises their shared guard.
function MultipleDemoPage() {
  const { t } = useTranslation(["common", "demo"]);
  return <EditableTableDemo title={t(TITLE)} view="multiple" />;
}
