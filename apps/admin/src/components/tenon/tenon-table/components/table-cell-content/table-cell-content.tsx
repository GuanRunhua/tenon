import { createContext, useContext } from "react";
import type { ReactNode } from "react";

type CellContent = { rowId: string; columnId: string; children: ReactNode };
export const TableCellContentContext = createContext<
  ((cell: CellContent) => ReactNode) | undefined
>(undefined);
// The id of the row a kit workflow edits, which a card lays out as a form.
export const TableEditedRowContext = createContext<string | undefined>(undefined);

// Native FlexRender remains the default; a kit workflow may replace only its owned cell content.
export function TableCellContent(props: CellContent) {
  const render = useContext(TableCellContentContext);
  return render ? render(props) : props.children;
}
