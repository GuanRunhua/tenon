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

const EXAMPLES = ["date-range", "date", "time", "date-time", "date-time-range"] as const;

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
            {EXAMPLES.map((example) => (
              <DropdownMenuItem
                key={example}
                render={<Link to="/demo/forms/date-time" hash={example} />}
              >
                {t(`demo:formDemo.${example}`)}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      }
    >
      {(config) => (
        <div className="@container">
          <div className="grid grid-cols-1 items-start gap-5 @[56rem]:grid-cols-2">
            <div id="date-range">
              <DatePickerDemo config={config} isRange />
            </div>
            <div id="date">
              <DatePickerDemo config={config} />
            </div>
            <div id="time">
              <TimePickerDemo config={config} />
            </div>
            <div id="date-time">
              <DatePickerDemo config={config} showTime />
            </div>
            <div id="date-time-range" className="col-span-full">
              <DatePickerDemo config={config} showTime isRange />
            </div>
          </div>
        </div>
      )}
    </FormDemoPage>
  );
}
