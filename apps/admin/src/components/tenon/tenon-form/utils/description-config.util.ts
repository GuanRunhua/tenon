import { TENON_DESCRIPTION_POSITION_KINDS } from "../constants/tenon-form-config.constants.ts";
import type { TenonDescriptionConfig } from "../hooks/use-tenon-form-config.ts";

// A kind change keeps compatible positions only; an explicitly conflicting pair is a programmer error.
export function resolveDescriptionConfig(
  inherited: TenonDescriptionConfig | undefined,
  declaration: TenonDescriptionConfig | undefined,
): TenonDescriptionConfig {
  // A position names its kind, so a declared position without a type selects that kind.
  const declaredKind =
    declaration?.position && TENON_DESCRIPTION_POSITION_KINDS[declaration.position];
  const type = declaration?.type ?? declaredKind ?? inherited?.type ?? "text";
  if (declaration?.position && declaredKind !== type) {
    throw new TypeError("description type and position must be compatible");
  }
  const position = declaration?.position ?? inherited?.position;
  if (type === "tooltip") {
    return { type, position: position === "control-inline-end" ? position : "label-inline-end" };
  }
  return { type, position: position === "label-block-end" ? position : "control-block-end" };
}
