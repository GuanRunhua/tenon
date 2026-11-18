import { z } from "zod";

import type { TenonFormConfig } from "#/components/tenon/tenon-form/hooks/use-tenon-form-config.ts";
import {
  roleColorsFieldsSchema,
  colorPolicyFieldsSchema,
  typographyFieldsSchema,
  radiusFieldsSchema,
  layoutPreferencesFieldsSchema,
  watermarkFieldsSchema,
} from "@tenon/contracts/schemas";

const factorSchema = z.number().nonnegative();
const materialSchema = z
  .tuple([z.number().min(0).max(1), z.number().nonnegative(), z.number().min(0).max(360)])
  .readonly();
const materialsSchema = z.strictObject({
  background: materialSchema,
  card: materialSchema,
  popover: materialSchema,
  panel: materialSchema,
  canvas: materialSchema,
  muted: materialSchema,
  accent: materialSchema,
  secondary: materialSchema,
});
// The finite rendering contract; its types derive from here. Form passes through because
// TenonFormConfig and TenonFormConfigProvider own its shape and per-leaf semantics.
export const tenonConfigSchema = z.strictObject({
  themeMode: z.enum(["light", "dark"]),
  tokens: z.strictObject({
    colors: roleColorsFieldsSchema,
    materials: z.strictObject({ light: materialsSchema, dark: materialsSchema }),
    colorPolicy: colorPolicyFieldsSchema.extend({ isNeutralInverted: z.boolean() }),
    // Admin resolves the preference's font id to this CSS family.
    typography: typographyFieldsSchema
      .omit({ font: true })
      .extend({ fontFamily: z.string().min(1) }),
    radius: radiusFieldsSchema.extend({
      factors: z.strictObject({
        small: factorSchema,
        item: factorSchema,
        card: factorSchema,
        guest: factorSchema,
        float: factorSchema,
      }),
    }),
    floating: z.strictObject({
      gapPx: z.number().nonnegative(),
      elevation: z.enum(["raised", "outline"]),
    }),
  }),
  components: z.strictObject({
    alert: z.strictObject({
      isIconFilled: z.boolean(),
      isSurfaceEmphasized: z.boolean(),
      isTitleColored: z.boolean(),
    }),
    chrome: z.strictObject({
      rounding: z.enum(["floating", "square"]),
      border: z.enum(["transparent", "solid"]),
    }),
    heading: z.strictObject({
      size: z.enum(["xl", "2xl"]),
      weight: z.union([z.literal(400), z.literal(600)]),
      letterSpacingEm: z.number(),
    }),
    table: z.strictObject({
      loadingDelayMs: z.number().nonnegative(),
      card: z.strictObject({
        radius: z.enum(["default", "base", "none"]),
        border: z.enum(["default", "transparent"]),
        elevation: z.enum(["default", "outlined-raised"]),
      }),
      toolbar: z.strictObject({ surface: z.enum(["default", "panel"]), hasDivider: z.boolean() }),
      header: z.strictObject({ surface: z.enum(["default", "muted"]) }),
      cell: z.strictObject({ hasEndDivider: z.boolean() }),
    }),
    chart: z.strictObject({ loadingDelayMs: z.number().nonnegative() }),
    dialog: z.strictObject({
      variant: z.enum(["plain", "sectioned"]),
      content: z.strictObject({
        radiusFactor: z.union([z.literal("default"), factorSchema]),
        elevation: z.enum(["default", "bordered-raised"]),
      }),
      header: z.strictObject({
        density: z.enum(["default", "compact", "comfortable"]),
        surface: z.enum(["default", "panel"]),
      }),
      body: z.strictObject({ padding: z.enum(["default", "section"]) }),
      group: z.strictObject({ variant: z.enum(["default", "card-divided"]) }),
      footer: z.strictObject({
        surface: z.enum(["default", "card"]),
        buttons: z.enum(["default", "joined"]),
      }),
    }),
    menu: z.strictObject({ paddingRem: z.number().nonnegative(), radiusFactor: factorSchema }),
    watermark: watermarkFieldsSchema,
  }),
  // Raw declarations retain legacy IDs; the validated rendering output exposes canonical effects.
  layout: layoutPreferencesFieldsSchema.transform((layout) => {
    if (layout.pageTransition === "fade-up") {
      return { ...layout, pageTransition: "slide" as const };
    }
    if (layout.pageTransition === "fade-scale") {
      return { ...layout, pageTransition: "zoom" as const };
    }
    return { ...layout, pageTransition: layout.pageTransition };
  }),
  form: z.custom<TenonFormConfig>(),
});
