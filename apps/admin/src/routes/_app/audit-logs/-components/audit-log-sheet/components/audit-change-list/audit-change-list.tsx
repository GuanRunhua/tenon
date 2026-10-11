import { RiArrowRightLine, RiErrorWarningLine } from "@remixicon/react";
import type { ParseKeys } from "i18next";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { useLocalizedText } from "#/hooks/use-localized-text.ts";
import { cn } from "#/lib/utils/class-names.util.ts";
import { getErrorCodeMessageKey } from "#/lib/utils/error-message.util.ts";
import { TableValue } from "#/routes/_app/-components/table-value/table-value.tsx";
import { DeletedMarker } from "#/routes/_app/audit-logs/-components/deleted-marker/deleted-marker.tsx";
import type { AuditLog, AuditTargetType } from "@tenon/contracts";
import { PERMISSIONS } from "@tenon/contracts/permissions";

type FieldKind = "text" | "boolean" | "permissions" | "roles";
type KnownField = { kind: FieldKind; label: ParseKeys<"audit-log"> };
type ItemKind = "permissions" | "roles" | "users";

// Fields current writers record, in reading order. Records are immutable, so anything else, such
// as a historical field name, still renders under its raw name with its JSON value.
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
} as const satisfies Record<AuditTargetType, Record<string, KnownField>>;

type AuditChangeListProps = { log: AuditLog };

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

// One labelled change; raw field names keep their recorded spelling in code type.
function ChangeEntry({
  label,
  isRaw = false,
  children,
}: {
  label: string;
  isRaw?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="grid gap-1 border-t py-3 first:border-t-0 first:pt-0 last:pb-0">
      <dt className={cn("text-xs text-muted-foreground", isRaw && "font-mono break-all")}>
        {label}
      </dt>
      <dd className="m-0 min-w-0">{children}</dd>
    </div>
  );
}

// Renders a record's changes generically: localized known fields, raw unknown fields, resolved
// references and the failure that stopped a rejected operation.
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
      return <TableValue value={null} />;
    }
    if (kind === "text" && typeof value === "string") {
      return <span className="break-words">{value}</span>;
    }
    if (kind === "boolean" && typeof value === "boolean") {
      return <span>{t(value ? "values.yes" : "values.no")}</span>;
    }
    return <code className="font-mono text-xs break-all">{JSON.stringify(value)}</code>;
  }

  // Permission keys use catalog labels; role keys and user IDs use the names resolved with the page.
  function renderItem(kind: ItemKind, item: string) {
    if (kind === "permissions") {
      const permission = PERMISSIONS.find((key) => key === item);
      return permission ? (
        <span>{t(`common:permissions.${permission}`)}</span>
      ) : (
        <code className="font-mono text-xs break-all">{item}</code>
      );
    }
    if (kind === "roles") {
      const role = log.references.roles.find((reference) => reference.key === item);
      if (!role) {
        return <code className="font-mono text-xs break-all">{item}</code>;
      }
      const name = localize(role.name);
      return (
        <>
          <span className="min-w-0 break-words" title={`${name} (${role.key})`}>
            {name}
            <span className="sr-only"> ({role.key})</span>
          </span>
          {role.deleted && <DeletedMarker />}
        </>
      );
    }
    const user = log.references.users.find((reference) => reference.id === item);
    if (!user) {
      return <code className="font-mono text-xs break-all">{item}</code>;
    }
    return (
      <>
        <span className="min-w-0 break-words">{user.name}</span>
        <span className="min-w-0 break-all text-muted-foreground">{user.email}</span>
        {user.deleted && <DeletedMarker />}
      </>
    );
  }

  function renderList(kind: ItemKind, items: readonly string[]) {
    if (!items.length) {
      return <TableValue value={null} />;
    }
    return (
      <ul className="grid gap-1">
        {items.map((item) => (
          <li key={item} className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5">
            {renderItem(kind, item)}
          </li>
        ))}
      </ul>
    );
  }

  // Arrays compare as sets: what the change added and what it removed.
  function renderListChange(kind: ItemKind, from: string[], to: string[]) {
    const added = to.filter((item) => !from.includes(item));
    const removed = from.filter((item) => !to.includes(item));
    if (!added.length && !removed.length) {
      return <span className="text-muted-foreground">{t("changes.none")}</span>;
    }
    return (
      <div className="grid gap-2">
        {added.length > 0 && (
          <div className="grid gap-1">
            <span className="text-xs font-medium">{t("changes.added")}</span>
            {renderList(kind, added)}
          </div>
        )}
        {removed.length > 0 && (
          <div className="grid gap-1">
            <span className="text-xs font-medium">{t("changes.removed")}</span>
            {renderList(kind, removed)}
          </div>
        )}
      </div>
    );
  }

  // A creation (`from: null`) lists only its initial value; other changes read `from → to`.
  function renderChange(name: string, from: unknown, to: unknown) {
    const field = Object.hasOwn(fields, name) ? fields[name] : undefined;
    const kind =
      field && hasKindShape(field.kind, from) && hasKindShape(field.kind, to)
        ? field.kind
        : undefined;
    let value: ReactNode;
    if (kind === "permissions" || kind === "roles") {
      const items = isStringList(to) ? to : [];
      value = isStringList(from) ? renderListChange(kind, from, items) : renderList(kind, items);
    } else if (from === null) {
      value = renderScalar(to, kind);
    } else {
      value = (
        <span className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
          {renderScalar(from, kind)}
          <RiArrowRightLine
            aria-hidden="true"
            className="size-3.5 shrink-0 text-muted-foreground"
          />
          <span className="sr-only">{t("changes.changedTo")}</span>
          {renderScalar(to, kind)}
        </span>
      );
    }
    return (
      <ChangeEntry key={name} label={field ? t(field.label) : name} isRaw={!field}>
        {value}
      </ChangeEntry>
    );
  }

  const { details } = log;
  const entries: ReactNode[] = [];
  if (log.outcome === "failure") {
    entries.push(
      <ChangeEntry key="failure" label={t("sheet.failure")}>
        <span className="flex gap-2">
          <RiErrorWarningLine
            aria-hidden="true"
            className="mt-0.5 size-4 shrink-0 text-destructive"
          />
          {/* The database requires a code on every failure; an unknown one reads as the generic error. */}
          {t(getErrorCodeMessageKey(log.errorCode ?? ""))}
        </span>
      </ChangeEntry>,
    );
    if (details.email !== undefined) {
      entries.push(
        <ChangeEntry key="attempted-email" label={t("sheet.attemptedEmail")}>
          <span className="break-all">{details.email}</span>
        </ChangeEntry>,
      );
    }
    if (details.key !== undefined) {
      entries.push(
        <ChangeEntry key="attempted-key" label={t("sheet.attemptedKey")}>
          <span className="break-all">{details.key}</span>
        </ChangeEntry>,
      );
    }
  }
  for (const [name, change] of changes) {
    entries.push(renderChange(name, change.from, change.to));
  }
  if (details.addedUserIds) {
    entries.push(
      <ChangeEntry key="addedUserIds" label={t("extras.addedUserIds")}>
        {renderList("users", details.addedUserIds)}
      </ChangeEntry>,
    );
  }
  if (details.removedUserIds) {
    entries.push(
      <ChangeEntry key="removedUserIds" label={t("extras.removedUserIds")}>
        {renderList("users", details.removedUserIds)}
      </ChangeEntry>,
    );
  }
  if (details.setupEmailRequested !== undefined) {
    entries.push(
      <ChangeEntry key="setupEmailRequested" label={t("extras.setupEmailRequested")}>
        {renderScalar(details.setupEmailRequested, "boolean")}
      </ChangeEntry>,
    );
  }
  if (!entries.length) {
    return <p className="text-muted-foreground">{t("changes.none")}</p>;
  }
  return <dl className="grid text-sm">{entries}</dl>;
}
