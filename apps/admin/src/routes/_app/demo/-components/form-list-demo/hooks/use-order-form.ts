import { useTenonForm } from "#/components/tenon/tenon-form/hooks/use-tenon-form.ts";

import type { OrderModel } from "../types/form-list-demo.types.ts";

// The Demo's Tenon form; its sections receive it, members included, typed by this hook's ReturnType.
export function useOrderForm(defaultValues: OrderModel, onSubmit: (value: OrderModel) => void) {
  return useTenonForm({ defaultValues, onSubmit: ({ value }) => onSubmit(value) });
}
export type OrderForm = ReturnType<typeof useOrderForm>;
