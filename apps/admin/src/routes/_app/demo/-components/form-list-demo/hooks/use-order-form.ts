import { useForm } from "@tanstack/react-form";

import type { OrderModel } from "../types/form-list-demo.types.ts";

// The Demo's native form; its sections receive it typed by this hook's ReturnType.
export function useOrderForm(defaultValues: OrderModel, onSubmit: (value: OrderModel) => void) {
  return useForm({ defaultValues, onSubmit: ({ value }) => onSubmit(value) });
}
export type OrderForm = ReturnType<typeof useOrderForm>;
