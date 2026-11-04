import { useId, useState } from "react";
import { useTranslation } from "react-i18next";

import { TenonDescriptions } from "#/components/tenon/tenon-descriptions/tenon-descriptions.tsx";
import { Badge } from "#/components/ui/badge.tsx";
import { MemberHistory } from "#/routes/_app/demo/templates/-components/member-history/member-history.tsx";

type SampleMember = {
  name: string;
  employeeId: string;
  email: string;
  phone: string;
  department: string;
  manager: string | null;
  notes: string;
  roles: readonly string[];
  twoFactor: string;
  passkeys: number;
  createdAt: Date;
};

// The overview view: field cards in the wider column beside the history card, stacking into one
// column once the page body is narrower than 768px (48rem).
export function MemberOverview() {
  const { t } = useTranslation(["demo"]);
  const basicsId = useId();
  const accessId = useId();
  const [createdAt] = useState(() => new Date(Date.now() - 32 * 24 * 3_600_000));
  const member: SampleMember = {
    name: t("templatesDemo.detail.name"),
    employeeId: "E-10248",
    email: t("templatesDemo.detail.email"),
    phone: "+61 400 010 248",
    department: t("templatesDemo.detail.sample.department"),
    manager: null,
    notes: t("templatesDemo.detail.sample.notes"),
    roles: [t("templatesDemo.detail.sample.leadRole"), t("templatesDemo.detail.sample.reportRole")],
    twoFactor: t("templatesDemo.detail.sample.twoFactor"),
    passkeys: 2,
    createdAt,
  };
  return (
    <div className="@container">
      <div className="grid items-start gap-4 @3xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="grid min-w-0 gap-4">
          <section
            aria-labelledby={basicsId}
            className="min-w-0 rounded-xl border bg-card p-5 sm:p-6"
          >
            <h2 id={basicsId} className="mb-3 text-base font-semibold">
              {t("templatesDemo.detail.basics")}
            </h2>
            <TenonDescriptions
              data={member}
              columns={2}
              items={[
                { key: "name", label: t("templatesDemo.detail.fields.name") },
                { key: "employeeId", label: t("templatesDemo.detail.fields.employeeId") },
                { key: "email", label: t("templatesDemo.detail.fields.email"), copyable: true },
                { key: "phone", label: t("templatesDemo.detail.fields.phone") },
                { key: "department", label: t("templatesDemo.detail.fields.department") },
                { key: "manager", label: t("templatesDemo.detail.fields.manager") },
                { key: "notes", label: t("templatesDemo.detail.fields.notes"), span: "full" },
              ]}
            />
          </section>
          <section
            aria-labelledby={accessId}
            className="min-w-0 rounded-xl border bg-card p-5 sm:p-6"
          >
            <h2 id={accessId} className="mb-3 text-base font-semibold">
              {t("templatesDemo.detail.access")}
            </h2>
            <TenonDescriptions
              data={member}
              columns={2}
              items={[
                {
                  key: "roles",
                  label: t("templatesDemo.detail.fields.roles"),
                  render: ({ roles }) => (
                    <span className="flex flex-wrap gap-1">
                      {roles.map((role) => (
                        <Badge
                          key={role}
                          variant="outline"
                          className="rounded-[min(6px,var(--radius))]"
                        >
                          {role}
                        </Badge>
                      ))}
                    </span>
                  ),
                },
                { key: "twoFactor", label: t("templatesDemo.detail.fields.twoFactor") },
                {
                  key: "passkeys",
                  label: t("templatesDemo.detail.fields.passkeys"),
                  valueType: "number",
                },
                {
                  key: "createdAt",
                  label: t("templatesDemo.detail.fields.createdAt"),
                  valueType: "dateTime",
                },
              ]}
            />
          </section>
        </div>
        <MemberHistory hasViewAll />
      </div>
    </div>
  );
}
