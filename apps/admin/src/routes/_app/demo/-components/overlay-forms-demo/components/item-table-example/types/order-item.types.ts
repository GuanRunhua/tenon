// One line of the page form's order; the item drawer edits a copy of it.
export type OrderItem = {
  id: string;
  name: string;
  quantity: number | null;
  unitPrice: number | null;
};

// The item values the drawer shows as fields.
export type OrderItemField = "name" | "quantity" | "unitPrice";
