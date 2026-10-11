import { cn } from "cn";
import { useContext } from "react";
import type { ComponentProps, CSSProperties } from "react";

import {
  FORM_CONTROL_HEIGHTS,
  FormPresentationContext,
  useFormPresentation,
} from "./hooks/use-form-presentation.ts";
import type { FormPresentationProfile } from "./hooks/use-form-presentation.ts";

type FormPresentationProps = ComponentProps<"div"> & { profile?: FormPresentationProfile };

// This scope changes presentation only; forms and immediate-save settings keep their own state.
export function FormPresentation({ profile = {}, children, ...props }: FormPresentationProps) {
  const parent = useContext(FormPresentationContext);
  const declaration: FormPresentationProfile = { ...parent };
  // A nested scene can declare just its layout without erasing another explicit property.
  for (const key of Object.keys(profile)) {
    const value: unknown = Reflect.get(profile, key);
    if (value !== undefined) {
      Reflect.set(declaration, key, value);
    }
  }
  return (
    <FormPresentationContext.Provider value={declaration}>
      <PresentationScope {...props}>{children}</PresentationScope>
    </FormPresentationContext.Provider>
  );
}

// Attributes and variables are the same contract used by standalone shared fields and scoped actions.
function PresentationScope({ className, style, ...props }: ComponentProps<"div">) {
  const profile = useFormPresentation();
  const scopeStyle: CSSProperties & { "--form-control-height": string } = {
    "--form-control-height": FORM_CONTROL_HEIGHTS[profile.size],
    ...style,
  };
  return (
    <div
      {...props}
      data-form-presentation=""
      data-form-variant={profile.variant}
      data-form-size={profile.size}
      className={cn("tenon-form-presentation", className)}
      style={scopeStyle}
    />
  );
}
