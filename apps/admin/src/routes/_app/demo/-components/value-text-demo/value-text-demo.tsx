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

import { CopyExample } from "./components/copy-example/copy-example.tsx";
import { MaskedExample } from "./components/masked-example/masked-example.tsx";
import { RelativeTimeExample } from "./components/relative-time-example/relative-time-example.tsx";

const HOUR = 3_600_000;
// Last sign-in offsets from the page's opening; Ahmed has never signed in.
const USERS = [
  { name: "Lin Mei", email: "lin.mei@example.test", lastSignIn: -2.5 * HOUR },
  { name: "Chen Jie", email: "chen.jie@example.test", lastSignIn: -20_000 },
  { name: "Priya Nair", email: "priya.nair@example.test", lastSignIn: -49 * HOUR },
  { name: "Sofia Rossi", email: "sofia.rossi@example.test", lastSignIn: -8 * 24 * HOUR },
  { name: "Ahmed Khan", email: "ahmed.khan@example.test", lastSignIn: null },
] as const;

// Copy, masked and relative-time value text, ending with relative time's first consumer.
export function ValueTextDemo() {
  const { t } = useTranslation(["demo"]);
  const [openedAt] = useState(() => Date.now());
  return (
    <div className="grid gap-5">
      <CopyExample />
      <MaskedExample />
      <RelativeTimeExample />
      <DemoBlock
        title={t("displayDemo.valueText.usersTitle")}
        description={t("displayDemo.valueText.usersDescription")}
      >
        <div className="overflow-hidden rounded-xl border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("displayDemo.fields.name")}</TableHead>
                <TableHead>{t("displayDemo.fields.email")}</TableHead>
                <TableHead>{t("displayDemo.fields.lastSignInAt")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {USERS.map((user) => (
                <TableRow key={user.email}>
                  <TableCell className="font-medium whitespace-normal">{user.name}</TableCell>
                  <TableCell className="[overflow-wrap:anywhere] whitespace-normal">
                    {user.email}
                  </TableCell>
                  <TableCell className="whitespace-normal">
                    <TableValue
                      value={user.lastSignIn === null ? null : new Date(openedAt + user.lastSignIn)}
                      valueType={{ type: "dateTime", relative: true }}
                      empty={
                        <span className="text-muted-foreground">
                          {t("displayDemo.fields.never")}
                        </span>
                      }
                    />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </DemoBlock>
    </div>
  );
}
