import { RiCloseLine } from "@remixicon/react";
import { useEffect, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { Button } from "#/components/ui/button.tsx";
import { Popover, PopoverContent, PopoverTrigger } from "#/components/ui/popover.tsx";

import { SelectName } from "./components/select-name/select-name.tsx";
import type { SelectedName } from "./types/tenon-select-overflow.types.ts";
import { getSelectValueKey } from "./utils/select-value.util.ts";

type TenonSelectOverflowProps<Value> = {
  // Folded selections in model order.
  values: readonly Value[];
  getName: (value: Value) => SelectedName<Value>;
  // Editable fields remove a folded value here, naming each remove button by the value's text;
  // read-only fields only list them.
  removal?: { onRemove: (value: Value) => void; getText: (value: Value) => string };
  isDisabled?: boolean;
  // The field label's element, which leads the "+n" name, such as "Skills 2 more selected".
  labelId?: string;
};

// The "+n" tag for selections beyond maxTagCount. Its Popover lists them for removal when the
// field is editable and for inspection when read-only; disabled fields cannot open it, and
// disabling closes it. Opening it never searches.
export function TenonSelectOverflow<Value>({
  values,
  getName,
  removal,
  isDisabled = false,
  labelId,
}: TenonSelectOverflowProps<Value>) {
  const { t } = useTranslation(["common"]);
  const triggerId = useId();
  const [isOpen, setIsOpen] = useState(false);
  if (isDisabled && isOpen) {
    setIsOpen(false);
  }
  const listRef = useRef<HTMLUListElement>(null);
  // After a removal, focus moves to the row that took the removed row's place, or the last row.
  const focusIndex = useRef<number | null>(null);
  useEffect(() => {
    if (focusIndex.current === null) {
      return;
    }
    const buttons = listRef.current?.querySelectorAll("button") ?? [];
    buttons[Math.min(focusIndex.current, buttons.length - 1)]?.focus();
    focusIndex.current = null;
  }, [values]);
  return (
    <Popover open={isOpen} onOpenChange={(open) => setIsOpen(open && !isDisabled)}>
      {/* The label's text and the trigger's own aria-label form its name; the trigger keeps the
          tags' 21px height. */}
      <PopoverTrigger
        render={<Button type="button" variant="secondary" size="xs" />}
        id={triggerId}
        disabled={isDisabled}
        aria-label={t("form.moreSelected", { count: values.length })}
        aria-labelledby={labelId === undefined ? undefined : `${labelId} ${triggerId}`}
        data-select-overflow=""
        className="h-[calc(--spacing(5.25))] rounded-sm px-1.5 font-medium"
      >
        +{values.length}
      </PopoverTrigger>
      <PopoverContent
        align="start"
        aria-label={t("form.moreSelected", { count: values.length })}
        className="w-64 gap-0 p-1"
      >
        <ul ref={listRef} className="grid max-h-60 gap-0.5 overflow-y-auto">
          {values.map((value, index) => (
            <li
              key={getSelectValueKey(value)}
              className="flex min-h-8 min-w-0 items-center gap-2 rounded-md px-2 text-sm"
            >
              <span className="flex min-w-0 flex-1">
                <SelectName value={value} name={getName(value)} />
              </span>
              {removal && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  aria-label={t("form.removeValue", { name: removal.getText(value) })}
                  onClick={() => {
                    focusIndex.current = index;
                    removal.onRemove(value);
                  }}
                >
                  <RiCloseLine aria-hidden="true" />
                </Button>
              )}
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
}
