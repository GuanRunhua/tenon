import { RiShieldCheckLine, RiTimeLine, RiUserForbidLine } from "@remixicon/react";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { TenonDescriptions } from "#/components/tenon/tenon-descriptions/tenon-descriptions.tsx";
import type {
  TenonDescriptionsColumns,
  TenonDescriptionsItem,
} from "#/components/tenon/tenon-descriptions/tenon-descriptions.tsx";
import type {
  BooleanOptions,
  EnumOptions,
} from "#/components/tenon/tenon-value/types/tenon-value.types.ts";
import { Badge } from "#/components/ui/badge.tsx";
import { DemoBlock } from "#/routes/_app/demo/-components/demo-block/demo-block.tsx";

import { ContainerWidthsExample } from "./components/container-widths-example/container-widths-example.tsx";
import { DetailSheetExample } from "./components/detail-sheet-example/detail-sheet-example.tsx";
import { LabelWrapExample } from "./components/label-wrap-example/label-wrap-example.tsx";

type DemoUser = {
  name: string;
  email: string;
  status: "active" | "disabled" | "password-setup-required";
  roles: readonly string[];
  createdAt: Date;
  lastSignInAt: Date | null;
  twoFactorEnabled: boolean;
  emailVerified: boolean;
  balance: number;
  notes: string | null;
};

const STATUS_OPTIONS = {
  active: { label: "demo:displayDemo.statuses.active" },
  "password-setup-required": { label: "demo:displayDemo.statuses.setupRequired", icon: RiTimeLine },
  disabled: { label: "demo:displayDemo.statuses.disabled", icon: RiUserForbidLine, tone: "danger" },
} as const satisfies EnumOptions<DemoUser["status"]>;
const VERIFIED_OPTIONS = {
  true: { label: "demo:displayDemo.verified.true", icon: RiShieldCheckLine, tone: "positive" },
  false: { label: "demo:displayDemo.verified.false", tone: "warning" },
} as const satisfies BooleanOptions;
// Page-sized steps on the Tailwind container scale (2xl = 42rem, 5xl = 64rem).
const EXPLICIT_COLUMNS = {
  base: 1,
  "2xl": 2,
  "5xl": 3,
} as const satisfies TenonDescriptionsColumns;
const HOUR = 3_600_000;

function RoleTags({ roles }: { roles: readonly string[] }) {
  return (
    <span className="flex flex-wrap gap-1">
      {roles.map((role) => (
        <Badge key={role} variant="outline" className="rounded-[min(6px,var(--radius))]">
          {role}
        </Badge>
      ))}
    </span>
  );
}

// One synthetic user record shown as a sheet, a detail page, an explicit column map, both layouts,
// one-line labels and fixed container widths.
export function DescriptionsDemo() {
  const { t } = useTranslation(["demo"]);
  // Signed in 2.5 hours before the page opened, so the relative value reads "2 hours ago".
  const [user] = useState<DemoUser>(() => ({
    name: "Lin Mei",
    email: "lin.mei@example.test",
    status: "active",
    roles: ["Operations", "Auditor", "Billing viewer"],
    createdAt: new Date(2026, 2, 3, 9, 15),
    lastSignInAt: new Date(Date.now() - 2.5 * HOUR),
    twoFactorEnabled: true,
    emailVerified: true,
    balance: 12345.6,
    notes: null,
  }));
  const userItems: TenonDescriptionsItem<DemoUser>[] = [
    { key: "name", label: t("displayDemo.fields.name") },
    { key: "email", label: t("displayDemo.fields.email"), copyable: true },
    {
      key: "status",
      label: t("displayDemo.fields.status"),
      valueType: { type: "enum", options: STATUS_OPTIONS },
    },
    {
      key: "roles",
      label: t("displayDemo.fields.roles"),
      render: ({ roles }) => <RoleTags roles={roles} />,
    },
    { key: "createdAt", label: t("displayDemo.fields.createdAt"), valueType: "dateTime" },
    {
      key: "lastSignInAt",
      label: t("displayDemo.fields.lastSignInAt"),
      valueType: { type: "dateTime", relative: true },
      empty: <span className="text-muted-foreground">{t("displayDemo.fields.never")}</span>,
    },
    { key: "twoFactorEnabled", label: t("displayDemo.fields.twoFactor"), valueType: "boolean" },
    {
      key: "emailVerified",
      label: t("displayDemo.fields.emailVerified"),
      valueType: { type: "boolean", options: VERIFIED_OPTIONS },
    },
    {
      key: "balance",
      label: t("displayDemo.fields.balance"),
      valueType: { type: "money", currency: "AUD" },
    },
    // Clamps to the active column count.
    { key: "notes", label: t("displayDemo.fields.notes"), span: 3 },
  ];
  const notedUser: DemoUser = { ...user, notes: t("displayDemo.descriptions.longNote") };
  const notedItems: TenonDescriptionsItem<DemoUser>[] = [
    ...userItems.filter((item) => ["name", "email", "status", "lastSignInAt"].includes(item.key)),
    { key: "notes", label: t("displayDemo.fields.notes"), span: "full", layout: "vertical" },
  ];
  return (
    <div className="grid gap-5">
      <DetailSheetExample />
      <DemoBlock
        title={t("displayDemo.descriptions.pageTitle")}
        description={t("displayDemo.descriptions.pageDescription")}
      >
        <TenonDescriptions data={user} items={userItems} columns={3} />
      </DemoBlock>
      <DemoBlock
        title={t("displayDemo.descriptions.mapTitle")}
        description={t("displayDemo.descriptions.mapDescription")}
      >
        <TenonDescriptions data={user} items={userItems} columns={EXPLICIT_COLUMNS} />
      </DemoBlock>
      <DemoBlock
        title={t("displayDemo.descriptions.layoutTitle")}
        description={t("displayDemo.descriptions.layoutDescription")}
      >
        <div className="grid gap-6">
          <div className="grid gap-2">
            <h3 className="text-xs font-medium text-muted-foreground">
              {t("displayDemo.descriptions.verticalBlock")}
            </h3>
            <TenonDescriptions data={user} items={userItems} columns={3} layout="vertical" />
          </div>
          <div className="grid gap-2">
            <h3 className="text-xs font-medium text-muted-foreground">
              {t("displayDemo.descriptions.verticalItem")}
            </h3>
            <TenonDescriptions data={notedUser} items={notedItems} columns={2} />
          </div>
        </div>
      </DemoBlock>
      <LabelWrapExample />
      <ContainerWidthsExample data={user} items={userItems} explicitColumns={EXPLICIT_COLUMNS} />
    </div>
  );
}
