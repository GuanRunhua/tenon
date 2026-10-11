import { useId, useState } from "react";
import { useTranslation } from "react-i18next";

import { FormMessage } from "#/components/form/form-message/form-message.tsx";
import { FormPresentation } from "#/components/form/form-presentation/form-presentation.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Checkbox } from "#/components/ui/checkbox.tsx";
import { Input } from "#/components/ui/input.tsx";
import { useLocalizedText } from "#/hooks/use-localized-text.ts";
import { useGetRoleList } from "#/lib/apis/role/get-role-list.api.ts";
import { getErrorMessage } from "#/lib/utils/error-message.util.ts";
import type { RoleSummary } from "@tenon/contracts";
type RolePickerProps = {
  value: string[];
  onChange: (value: string[]) => void;
  initialRoles?: RoleSummary[];
  disabled?: boolean;
};
// Catalog paging is independent of the 100-assignment limit; selected identities survive every address.
export function RolePicker({
  value,
  onChange,
  initialRoles = [],
  disabled = false,
}: RolePickerProps) {
  const pickerId = useId();
  const localize = useLocalizedText();
  const { t } = useTranslation(["role", "common"]);
  const [page, setPage] = useState(1);
  const [keyword, setKeyword] = useState("");
  const [known, setKnown] = useState(() => new Map(initialRoles.map((role) => [role.id, role])));
  const query = useGetRoleList({ page, pageSize: 20, q: keyword || undefined });
  // Query already seeded the effective address; adjusting local position avoids another read.
  if (
    query.isSuccess &&
    !query.isPlaceholderData &&
    !query.isFetching &&
    query.data &&
    query.data.pagination.page !== page
  ) {
    setPage(query.data.pagination.page);
  }
  const rows = query.data?.items ?? [];
  const pagination = query.data?.pagination;
  return (
    <div className="grid gap-3">
      <FormPresentation profile={{ layout: "inline" }} className="contents">
        <Input
          className="h-10 pointer-coarse:h-11"
          aria-label={t("labels.searchRoles")}
          placeholder={t("labels.searchRoles")}
          value={keyword}
          disabled={disabled}
          onChange={(event) => {
            setKeyword(event.target.value);
            setPage(1);
          }}
        />
      </FormPresentation>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm text-muted-foreground">
          {t("labels.selected", { count: value.length })}
        </span>
        {value.map((id) => {
          const role = rows.find((item) => item.id === id) ?? known.get(id);
          const label = role ? `${localize(role.name)} (${role.key})` : id;
          return (
            <Button
              data-form-action=""
              className="h-10 pointer-coarse:h-11"
              key={id}
              type="button"
              size="sm"
              variant="outline"
              disabled={disabled}
              aria-label={t("labels.removeSelection", { name: label })}
              onClick={() => onChange(value.filter((selected) => selected !== id))}
            >
              {label} ×
            </Button>
          );
        })}
        {value.length > 0 && (
          <Button
            data-form-action=""
            className="h-10 pointer-coarse:h-11"
            type="button"
            variant="link"
            disabled={disabled}
            onClick={() => onChange([])}
          >
            {t("labels.clear")}
          </Button>
        )}
      </div>
      <FormMessage
        tone="error"
        error={query.error}
        message={query.error ? getErrorMessage(query.error, t, "read") : undefined}
      />
      {query.isError && (
        <Button
          data-form-action=""
          className="h-10 pointer-coarse:h-11"
          type="button"
          variant="outline"
          onClick={() => void query.refetch()}
        >
          {t("labels.retry")}
        </Button>
      )}
      <div className="max-h-56 overflow-y-auto rounded-lg border" aria-busy={query.isFetching}>
        {rows.map((role) => (
          <label
            htmlFor={`${pickerId}-${role.id}`}
            key={role.id}
            className="flex min-h-10 items-center gap-3 border-b p-3 last:border-0 pointer-coarse:min-h-11"
          >
            <Checkbox
              id={`${pickerId}-${role.id}`}
              aria-label={`${localize(role.name)} (${role.key})`}
              checked={value.includes(role.id)}
              disabled={disabled || (!value.includes(role.id) && value.length >= 100)}
              onCheckedChange={(checked) => {
                if (checked) {
                  setKnown((previous) => new Map(previous).set(role.id, role));
                }
                onChange(checked ? [...value, role.id] : value.filter((id) => id !== role.id));
              }}
            />
            <span className="min-w-0">
              <span className="block truncate">{localize(role.name)}</span>
              <span className="text-xs text-muted-foreground">{role.key}</span>
            </span>
          </label>
        ))}
        {!query.isFetching && rows.length === 0 && !query.isError && (
          <p className="p-3 text-muted-foreground">{t("labels.noRoles")}</p>
        )}
        {query.isPending && <p className="p-3 text-muted-foreground">{t("labels.loading")}</p>}
      </div>
      {pagination && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs text-muted-foreground">
            {t("labels.page", { page: pagination.page, pages: Math.max(1, pagination.pageCount) })}
          </span>
          <div className="flex gap-2">
            <Button
              data-form-action=""
              className="h-10 pointer-coarse:h-11"
              type="button"
              variant="outline"
              disabled={disabled || !pagination.hasPreviousPage}
              onClick={() => setPage(Math.max(1, page - 1))}
            >
              {t("labels.previous")}
            </Button>
            <Button
              data-form-action=""
              className="h-10 pointer-coarse:h-11"
              type="button"
              variant="outline"
              disabled={disabled || !pagination.hasNextPage}
              onClick={() => setPage(page + 1)}
            >
              {t("labels.next")}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
