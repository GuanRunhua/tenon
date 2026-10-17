import { useState } from "react";
import { useTranslation } from "react-i18next";

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "#/components/ui/table.tsx";
import { TableValue } from "#/routes/_app/-components/table-value/table-value.tsx";
import { DemoBlock } from "#/routes/_app/demo/-components/demo-block/demo-block.tsx";
import { DemoSelect } from "#/routes/_app/demo/-components/demo-select/demo-select.tsx";

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
// Offsets from the moment the page opened, one or more per rule: just now, floored minutes and
// hours, calendar days and the cutoff date, and a future value.
const OFFSETS = [
  -20 * SECOND,
  -45 * MINUTE,
  -2.5 * HOUR,
  -23.5 * HOUR,
  -24.5 * HOUR,
  -49 * HOUR,
  -3 * DAY,
  -7 * DAY,
  5 * MINUTE,
];
const CUTOFFS = ["3", "7", "30"] as const;

function getOffsetUnit(distance: number) {
  if (distance < MINUTE) {
    return { unit: "second", size: SECOND };
  }
  if (distance < HOUR) {
    return { unit: "minute", size: MINUTE };
  }
  return distance < 3 * DAY ? { unit: "hour", size: HOUR } : { unit: "day", size: DAY };
}

// The offset in a readable unit, such as "-2.5 hr".
function formatOffset(offset: number, language: string) {
  const { unit, size } = getOffsetUnit(Math.abs(offset));
  return new Intl.NumberFormat(language, {
    style: "unit",
    unit,
    unitDisplay: "short",
    signDisplay: "always",
    maximumFractionDigits: 1,
  }).format(offset / size);
}

// Sample instants around the page's opening time, shown as stored and as relative text that
// refreshes on the shared minute clock.
export function RelativeTimeExample() {
  const { t, i18n } = useTranslation(["demo"]);
  const [openedAt] = useState(() => Date.now());
  const [cutoff, setCutoff] = useState<(typeof CUTOFFS)[number]>("7");
  return (
    <DemoBlock
      title={t("displayDemo.valueText.relativeTitle")}
      description={t("displayDemo.valueText.relativeDescription")}
      tools={
        <DemoSelect
          label={t("displayDemo.valueText.cutoff")}
          value={cutoff}
          items={CUTOFFS.map((value) => ({
            value,
            label: t("displayDemo.valueText.cutoffDays", { days: value }),
          }))}
          onChange={setCutoff}
        />
      }
    >
      <div className="overflow-hidden rounded-xl border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("displayDemo.valueText.stored")}</TableHead>
              <TableHead>{t("displayDemo.valueText.offset")}</TableHead>
              <TableHead>{t("displayDemo.valueText.shown")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {OFFSETS.map((offset) => {
              const date = new Date(openedAt + offset);
              return (
                <TableRow key={offset}>
                  <TableCell className="whitespace-normal">
                    <TableValue
                      value={date}
                      valueType={{ type: "dateTime", format: "yyyy-MM-dd HH:mm:ss" }}
                    />
                  </TableCell>
                  <TableCell className="whitespace-normal text-muted-foreground tabular-nums">
                    {formatOffset(offset, i18n.language)}
                  </TableCell>
                  <TableCell className="whitespace-normal">
                    <TableValue
                      value={date}
                      valueType={{ type: "dateTime", relative: { cutoffDays: Number(cutoff) } }}
                    />
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
    </DemoBlock>
  );
}
