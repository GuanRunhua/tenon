import { RiCalendarLine } from "@remixicon/react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";

import { Button } from "#/components/ui/button.tsx";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "#/components/ui/dropdown-menu.tsx";
import { DatePickerDemo } from "#/routes/_app/demo/-components/date-picker-demo/date-picker-demo.tsx";
import { FormDemoPage } from "#/routes/_app/demo/-components/form-demo-page/form-demo-page.tsx";
import { TimePickerDemo } from "#/routes/_app/demo/-components/time-picker-demo/time-picker-demo.tsx";

const TITLE = "navigation.dateTimeDemo";

export const Route = createFileRoute("/_app/demo/forms/date-time")({
  staticData: {
    title: TITLE,
    ns: ["demo"],
    nav: { icon: RiCalendarLine, group: "demo", order: 3 },
  },
  component: DateTimeDemoPage,
});

const EXAMPLES = [
  { id: "date-range", isRange: true },
  { id: "date" },
  { id: "time" },
  { id: "date-time", showTime: true },
  { id: "date-time-range", showTime: true, isRange: true },
] as const;

// Put the date range first and keep stable anchors for the other temporal examples.
function DateTimeDemoPage() {
  const { t } = useTranslation(["common", "demo"]);
  return (
    <FormDemoPage
      title={TITLE}
      actions={
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button type="button" variant="outline" />}>
            {t("demo:formDemo.jump")}
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-auto">
            {EXAMPLES.map(({ id }) => (
              <DropdownMenuItem key={id} render={<Link to="/demo/forms/date-time" hash={id} />}>
                {t(`demo:formDemo.${id}`)}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      }
    >
      {(config) => (
        <div className="@container">
          <div className="grid grid-cols-1 items-start gap-5 @[56rem]:grid-cols-2">
            {EXAMPLES.map(({ id, ...options }) => (
              <div
                key={id}
                id={id}
                className={id === "date-time-range" ? "col-span-full" : undefined}
              >
                {id === "time" ? (
                  <TimePickerDemo config={config} />
                ) : (
                  <DatePickerDemo config={config} {...options} />
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </FormDemoPage>
  );
}
