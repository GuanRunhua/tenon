import { Collapsible } from "@base-ui/react/collapsible";
import { RiArrowDownSLine, RiArrowRightLine } from "@remixicon/react";
import type { ParseKeys } from "i18next";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { TenonDescriptions } from "#/components/tenon/tenon-descriptions/tenon-descriptions.tsx";
import type { TenonDescriptionsItem } from "#/components/tenon/tenon-descriptions/tenon-descriptions.tsx";
import { TenonJsonViewer } from "#/components/tenon/tenon-json-viewer/tenon-json-viewer.tsx";
import { TenonValue } from "#/components/tenon/tenon-value/tenon-value.tsx";
import { Badge } from "#/components/ui/badge.tsx";
import { Button } from "#/components/ui/button.tsx";
import { useLocalizedText } from "#/hooks/use-localized-text.ts";
import { cn } from "#/lib/utils/class-names.util.ts";
import { EMAIL_LOCALE_LABELS } from "#/routes/_app/system/-constants/email-options.constants.ts";
import { DeletedMarker } from "#/routes/_app/system/logs/-components/deleted-marker/deleted-marker.tsx";
import { diffJson } from "#/routes/_app/system/logs/audit/-utils/json-diff.util.ts";
import type { JsonDiffEntry } from "#/routes/_app/system/logs/audit/-utils/json-diff.util.ts";
import type { AuditLog, AuditTargetType } from "@tenon/contracts";
import { PERMISSIONS } from "@tenon/contracts/permissions";

type FieldKind = "text" | "boolean" | "permissions" | "roles";
type KnownField = { kind: FieldKind; label: ParseKeys<"audit-log"> };
// `values` lists raw JSON items of an unknown field.
type ListKind = "permissions" | "roles" | "values";
// A listed item and what the change did to it; a creation's items carry no change.
type ListedItem = { item: string; change: "added" | "removed" | null };

// Fields current writers record, in reading order. Records are immutable, so anything else, such
// as a historical field name, still renders under its raw name with its JSON value: a scalar
// inline, a structure as its changed paths with the full values one disclosure away.
const KNOWN_FIELDS = {
  user: {
    name: { kind: "text", label: "fields.user.name" },
    email: { kind: "text", label: "fields.user.email" },
    passwordSetupRequired: { kind: "boolean", label: "fields.user.passwordSetupRequired" },
    disabled: { kind: "boolean", label: "fields.user.disabled" },
    deleted: { kind: "boolean", label: "fields.user.deleted" },
    roles: { kind: "roles", label: "fields.user.roles" },
  },
  role: {
    key: { kind: "text", label: "fields.role.key" },
    "name.en": { kind: "text", label: "fields.role.name.en" },
    "name.zh-CN": { kind: "text", label: "fields.role.name.zh-CN" },
    permissions: { kind: "permissions", label: "fields.role.permissions" },
    deleted: { kind: "boolean", label: "fields.role.deleted" },
  },
  // A test send changes no field; its recipient and language are extras.
  email: {},
} as const satisfies Record<AuditTargetType, Record<string, KnownField>>;

type AuditChangeListProps = { log: AuditLog };

// A diff row's value stays one line: scalars inline, structures as text up to the inline limit and
// as a size beyond it.
const CHIP_MAX_LENGTH = 48;
const CHIP = "rounded-sm bg-muted px-1.5 py-px font-mono text-xs wrap-anywhere";

function isStructure(value: unknown) {
  return typeof value === "object" && value !== null;
}

function isStringList(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === "string");
}

// A known field renders typed only when its recorded value still has the expected shape.
function hasKindShape(kind: FieldKind, value: unknown) {
  switch (kind) {
    case "text":
      return typeof value === "string" || value === null;
    case "boolean":
      return typeof value === "boolean" || value === null;
    default:
      return isStringList(value) || value === null;
  }
}

// Arrays compare as sets: the new value's items in its order, kept or added, then the removed ones.
function compareLists(from: readonly string[], to: readonly string[]) {
  return [
    ...to.map((item): ListedItem => ({ item, change: from.includes(item) ? null : "added" })),
    ...from
      .filter((item) => !to.includes(item))
      .map((item): ListedItem => ({ item, change: "removed" })),
  ];
}

// Renders a record's changes generically: localized known fields, raw unknown fields and resolved
// references. The Sheet states a failure's reason and attempt, so they stay out of this list.
export function AuditChangeList({ log }: AuditChangeListProps) {
  const { t } = useTranslation(["audit-log", "common"]);
  const localize = useLocalizedText();
  const fields: Readonly<Record<string, KnownField>> = KNOWN_FIELDS[log.targetType];
  const order = Object.keys(fields);
  // Known fields follow their declared order; unknown fields keep their recorded order after them.
  function rank(name: string) {
    const index = order.indexOf(name);
    return index === -1 ? order.length : index;
  }
  const changes = Object.entries(log.details.changes ?? {}).toSorted(
    ([first], [second]) => rank(first) - rank(second),
  );

  function renderScalar(value: unknown, kind: FieldKind | undefined) {
    if (value === null) {
      return <TenonValue value={null} />;
    }
    if (kind === "text" && typeof value === "string") {
      return <span className="wrap-break-word">{value}</span>;
    }
    if (kind === "boolean" && typeof value === "boolean") {
      return <span>{t(value ? "values.yes" : "values.no")}</span>;
    }
    return <TenonJsonViewer value={value} />;
  }

  // One compact value inside a diff row.
  function renderChip(value: unknown) {
    if (!isStructure(value)) {
      return <TenonJsonViewer value={value} />;
    }
    const text = JSON.stringify(value);
    if (text.length <= CHIP_MAX_LENGTH) {
      return <code className={CHIP}>{text}</code>;
    }
    return (
      <code className={CHIP}>
        {Array.isArray(value)
          ? `[…] ${t("common:json.items", { count: value.length })}`
          : `{…} ${t("common:json.keys", { count: Object.keys(value).length })}`}
      </code>
    );
  }

  // A previous value in Quiet Grey, its syntax colours included.
  function renderOld(value: ReactNode) {
    return <span className="text-muted-foreground **:text-inherit">{value}</span>;
  }

  function renderDiffEntry(entry: JsonDiffEntry) {
    switch (entry.kind) {
      case "changed":
        return (
          <span className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
            {renderOld(renderChip(entry.from))}
            <RiArrowRightLine
              aria-hidden="true"
              className="size-3.5 shrink-0 text-muted-foreground"
            />
            <span className="sr-only">{t("changes.changedTo")}</span>
            {renderChip(entry.to)}
          </span>
        );
      case "added":
      case "removed":
        return (
          <span className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
            <span className="text-xs text-muted-foreground">
              {t(entry.kind === "added" ? "changes.added" : "changes.removed")}
            </span>
            {entry.kind === "added" ? renderChip(entry.to) : renderOld(renderChip(entry.from))}
          </span>
        );
      default:
        return renderTags("values", [
          ...entry.added.map((item): ListedItem => ({
            item: JSON.stringify(item),
            change: "added",
          })),
          ...entry.removed.map((item): ListedItem => ({
            item: JSON.stringify(item),
            change: "removed",
          })),
        ]);
    }
  }

  // An unknown structured change lists only its changed paths; the recorded values open below in
  // one viewer. A creation has nothing to compare, so it shows its value.
  function renderStructured(name: string, from: unknown, to: unknown) {
    if (from === null) {
      return <TenonJsonViewer value={to} defaultExpandDepth={1} maxHeight="12rem" label={name} />;
    }
    return (
      <div className="grid justify-items-start gap-2">
        <ul className="grid w-full gap-1.5">
          {diffJson(from, to).map((entry) => (
            <li
              key={entry.path.join("\u0000")}
              className="grid grid-cols-[minmax(5rem,max-content)_minmax(0,1fr)] items-start gap-x-3 gap-y-1"
            >
              <span className="font-mono text-xs/5 wrap-anywhere text-muted-foreground">
                {entry.path.join(".")}
              </span>
              {renderDiffEntry(entry)}
            </li>
          ))}
        </ul>
        <Collapsible.Root className="grid w-full justify-items-start gap-2">
          <Collapsible.Trigger
            render={<Button type="button" variant="ghost" size="sm" className="-ml-2.5 text-xs" />}
          >
            <RiArrowDownSLine
              aria-hidden="true"
              className="transition-transform duration-(--tn-duration-disclosure) group-data-panel-open/button:rotate-180 motion-reduce:transition-none"
            />
            <span className="group-data-panel-open/button:hidden">
              {t("changes.showFullValues")}
            </span>
            <span className="hidden group-data-panel-open/button:inline">
              {t("changes.hideFullValues")}
            </span>
          </Collapsible.Trigger>
          <Collapsible.Panel
            className="tenon-disclosure-motion w-full overflow-hidden"
            render={(props, state) => (
              <div {...props} inert={!state.open} aria-hidden={!state.open} />
            )}
          >
            <TenonJsonViewer value={{ from, to }} maxHeight="16rem" inline="never" label={name} />
          </Collapsible.Panel>
        </Collapsible.Root>
      </div>
    );
  }

  // One neutral tag: an added item is marked "+" and a removed one "−" and struck through, each with
  // its spoken name, so status colours stay reserved for the record's outcome. Permission keys use
  // catalog labels and role keys the names resolved with the page; unknown keys stay as recorded.
  function renderTag(kind: ListKind, { item, change }: ListedItem) {
    const permission = kind === "permissions" ? PERMISSIONS.find((key) => key === item) : undefined;
    const role =
      kind === "roles"
        ? log.references.roles.find((reference) => reference.key === item)
        : undefined;
    let label: ReactNode = <code className="font-mono">{item}</code>;
    // A truncated tag keeps its full text on hover; catalog labels are short enough to need none.
    let title: string | undefined = item;
    if (permission) {
      label = t(`common:permissions.${permission}`);
      title = undefined;
    } else if (role) {
      const name = localize(role.name);
      label = (
        <>
          {name}
          <span className="sr-only"> ({role.key})</span>
        </>
      );
      title = `${name} (${role.key})`;
    }
    return (
      <li key={item} className="flex max-w-full min-w-0 items-center gap-1">
        <Badge
          variant={change === "removed" ? "outline" : "secondary"}
          className={cn(
            "max-w-full rounded-[min(6px,var(--radius))] font-normal",
            change === "added" && "font-semibold",
            change === "removed" && "text-muted-foreground",
          )}
        >
          {change && (
            <>
              <span aria-hidden="true">{change === "added" ? "+" : "−"}</span>
              <span className="sr-only">
                {t(change === "added" ? "changes.added" : "changes.removed")}{" "}
              </span>
            </>
          )}
          <span className={cn("truncate", change === "removed" && "line-through")} title={title}>
            {label}
          </span>
        </Badge>
        {role?.deleted && <DeletedMarker />}
      </li>
    );
  }

  // One wrapping row of tags; a list left empty reads as the empty value.
  function renderTags(kind: ListKind, items: readonly ListedItem[]) {
    if (!items.length) {
      return <TenonValue value={null} />;
    }
    return <ul className="flex flex-wrap gap-1.5">{items.map((item) => renderTag(kind, item))}</ul>;
  }

  // Member extras name each user on its own line with the email and deleted marker.
  function renderUsers(ids: readonly string[]) {
    return (
      <ul className="grid gap-1">
        {ids.map((id) => {
          const user = log.references.users.find((reference) => reference.id === id);
          return (
            <li key={id} className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5">
              {user ? (
                <>
                  <span className="min-w-0 wrap-break-word">{user.name}</span>
                  <span className="min-w-0 break-all text-muted-foreground">{user.email}</span>
                  {user.deleted && <DeletedMarker />}
                </>
              ) : (
                <code className="font-mono text-xs break-all">{id}</code>
              )}
            </li>
          );
        })}
      </ul>
    );
  }

  // A creation (`from: null`) lists only its initial value; other changes read `from → to`.
  function renderChange(name: string, field: KnownField | undefined, from: unknown, to: unknown) {
    const kind =
      field && hasKindShape(field.kind, from) && hasKindShape(field.kind, to)
        ? field.kind
        : undefined;
    if (!kind && (isStructure(from) || isStructure(to))) {
      return renderStructured(name, from, to);
    }
    if (kind === "permissions" || kind === "roles") {
      const items = isStringList(to) ? to : [];
      return renderTags(
        kind,
        isStringList(from)
          ? compareLists(from, items)
          : items.map((item) => ({ item, change: null })),
      );
    }
    if (from === null) {
      return renderScalar(to, kind);
    }
    return (
      <span className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
        <span className="text-muted-foreground">{renderScalar(from, kind)}</span>
        <RiArrowRightLine aria-hidden="true" className="size-3.5 shrink-0 text-muted-foreground" />
        <span className="sr-only">{t("changes.changedTo")}</span>
        {renderScalar(to, kind)}
      </span>
    );
  }

  // Each row renders itself; change rows take a prefixed key so no recorded name meets a log member
  // or an extra. Raw field names keep their recorded spelling in code type.
  const items: TenonDescriptionsItem<AuditLog>[] = changes.map(([name, change]) => {
    const field = Object.hasOwn(fields, name) ? fields[name] : undefined;
    return {
      key: `changes.${name}`,
      label: field ? t(field.label) : <span className="font-mono break-all">{name}</span>,
      render: () => renderChange(name, field, change.from, change.to),
    };
  });
  const { addedUserIds, removedUserIds, setupEmailRequested } = log.details;
  if (addedUserIds?.length) {
    items.push({
      key: "addedUserIds",
      label: t("extras.addedUserIds"),
      render: () => renderUsers(addedUserIds),
    });
  }
  if (removedUserIds?.length) {
    items.push({
      key: "removedUserIds",
      label: t("extras.removedUserIds"),
      render: () => renderUsers(removedUserIds),
    });
  }
  if (setupEmailRequested !== undefined) {
    items.push({
      key: "setupEmailRequested",
      label: t("extras.setupEmailRequested"),
      render: () => renderScalar(setupEmailRequested, "boolean"),
    });
  }
  if (log.details.welcomeEmailRequested !== undefined) {
    items.push({
      key: "welcomeEmailRequested",
      label: t("extras.welcomeEmailRequested"),
      render: () => renderScalar(log.details.welcomeEmailRequested, "boolean"),
    });
  }
  if (log.details.passwordResetEmailRequested !== undefined) {
    items.push({
      key: "passwordResetEmailRequested",
      label: t("extras.passwordResetEmailRequested"),
      render: () => renderScalar(log.details.passwordResetEmailRequested, "boolean"),
    });
  }
  if (log.details.recipient !== undefined) {
    items.push({
      key: "recipient",
      label: t("extras.recipient"),
      render: () => log.details.recipient,
    });
  }
  const { locale } = log.details;
  if (locale !== undefined) {
    items.push({
      key: "locale",
      label: t("extras.locale"),
      render: () => t(EMAIL_LOCALE_LABELS[locale]),
    });
  }
  if (!items.length) {
    return (
      <p className="text-xs text-muted-foreground">
        {t(log.outcome === "failure" ? "changes.failed" : "changes.noField")}
      </p>
    );
  }
  return <TenonDescriptions data={log} items={items} labelWidth="10rem" />;
}
