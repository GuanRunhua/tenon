import type { OrderItem, OrderItemField } from "../types/order-item.types.ts";

type TranslateIssue = (
  key: "common:validation.required" | "common:validation.minValue",
  params?: { min: number },
) => string;

const MINIMUMS = [
  ["quantity", 1],
  ["unitPrice", 0],
] as const;

// The rules an order item meets, shared by the item drawer's validation and the page form's submit
// check: each broken field in display order, with its message.
export function getOrderItemIssues(item: OrderItem, translate: TranslateIssue) {
  const issues: { field: OrderItemField; message: string }[] = [];
  if (item.name.trim() === "") {
    issues.push({ field: "name", message: translate("common:validation.required") });
  }
  for (const [field, min] of MINIMUMS) {
    const value = item[field];
    if (value === null) {
      issues.push({ field, message: translate("common:validation.required") });
    } else if (value < min) {
      issues.push({ field, message: translate("common:validation.minValue", { min }) });
    }
  }
  return issues;
}
