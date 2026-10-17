import { useTranslation } from "react-i18next";

// Each visible symbol is decoration; assistive technology hears its translated meaning instead.
const SYMBOLS = {
  empty: { text: "—", className: "text-muted-foreground", labelKey: "form.emptyValue" },
  password: { text: "••••••••", className: undefined, labelKey: "form.passwordSet" },
} as const;

// Stands in for a read-only value: a muted dash, as tables show, for an empty value, or a fixed
// mask that shows a password is set without revealing its length.
export function TenonFormValueSymbol({ type }: { type: "empty" | "password" }) {
  const { t } = useTranslation(["common"]);
  const symbol = SYMBOLS[type];
  return (
    <>
      <span aria-hidden="true" className={symbol.className}>
        {symbol.text}
      </span>
      <span className="sr-only">{t(symbol.labelKey)}</span>
    </>
  );
}
