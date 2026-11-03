// An unsaved line has no id until the backend assigns one.
export type OrderLine = {
  id?: number;
  name: string;
  quantity: number | null;
  price: number | null;
};
export type OrderModel = { supplier: string; items: OrderLine[] };

type OrderLineField = "name" | "quantity" | "price";
// The parts of the List's bound render props the line items use.
export type OrderLineRow = {
  key: string;
  index: number;
  getFieldName: <const Field extends OrderLineField>(field: Field) => `items[${number}].${Field}`;
  remove: () => void;
  moveTo: (destination: number) => void;
};
export type OrderLineBinding = {
  rows: readonly OrderLineRow[];
  add: (line: OrderLine) => { key: string; index: number; value: OrderLine } | undefined;
  readOnly: boolean;
  disabled: boolean;
};
