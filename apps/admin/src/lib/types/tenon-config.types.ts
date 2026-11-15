import type { z } from "zod";

import type { TenonFormConfig } from "#/components/tenon/tenon-form/hooks/use-tenon-form-config.ts";
import type { tenonConfigSchema } from "#/lib/schemas/tenon-config.schema.ts";
import type { Materials } from "#/lib/theme/types/theme-profile.types.ts";
import type { LayoutPreferences } from "@tenon/contracts/schemas";

export type TenonConfig = z.infer<typeof tenonConfigSchema>;
type TenonTokens = TenonConfig["tokens"];
type PartialLeaves<T> = {
  [Key in keyof T]?: T[Key] extends object ? PartialLeaves<T[Key]> : T[Key];
};
export type TenonTokensInput = Omit<PartialLeaves<TenonTokens>, "materials"> & {
  materials?: { light?: Partial<Materials>; dark?: Partial<Materials> };
};
export type TenonComponentConfigInput = PartialLeaves<TenonConfig["components"]>;
export type TenonConfigInput = {
  themeMode?: TenonConfig["themeMode"];
  tokens?: TenonTokensInput;
  components?: TenonComponentConfigInput;
  layout?: Partial<LayoutPreferences>;
  form?: TenonFormConfig;
};
export type TenonThemePreset = {
  tokens?: Pick<TenonTokensInput, "colors" | "materials" | "radius" | "floating"> & {
    typography?: Pick<TenonTokensInput["typography"] & {}, "fontFamily">;
    colorPolicy?: { isNeutralInverted?: boolean };
  };
  components?: Omit<TenonComponentConfigInput, "watermark">;
};
export type TenonConfigSnapshot = Readonly<TenonConfig> & {
  readonly derived: {
    readonly colors: Readonly<
      Record<
        keyof TenonTokens["colors"],
        Readonly<{ actualHex: string; recommendedHex: string; isAdjusted: boolean }>
      >
    >;
  };
};
