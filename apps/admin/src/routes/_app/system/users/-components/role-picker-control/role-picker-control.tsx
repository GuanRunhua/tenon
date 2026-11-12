import type { ComponentProps } from "react";

import { RolePicker } from "#/routes/_app/system/users/-components/role-picker/role-picker.tsx";

type RolePickerControlProps = ComponentProps<typeof RolePicker> &
  Pick<
    ComponentProps<"div">,
    "id" | "aria-labelledby" | "aria-describedby" | "aria-invalid" | "children"
  >;

// The custom control a TenonFormItem renders for role choices. The picker keeps its own choice
// labels, so its row names a group that takes a failed submit's focus.
export function RolePickerControl({
  id,
  "aria-labelledby": labelledBy,
  "aria-describedby": describedBy,
  "aria-invalid": isInvalid,
  children,
  value,
  onChange,
  initialRoles,
  disabled,
}: RolePickerControlProps) {
  return (
    <div
      id={id}
      role="group"
      data-form-composite=""
      data-form-invalid={isInvalid}
      tabIndex={-1}
      aria-labelledby={labelledBy}
      aria-describedby={describedBy}
      className="grid gap-3"
    >
      <RolePicker
        value={value}
        onChange={onChange}
        initialRoles={initialRoles}
        disabled={disabled}
      />
      {children}
    </div>
  );
}
