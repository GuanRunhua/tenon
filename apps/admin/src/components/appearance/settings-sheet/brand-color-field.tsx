import { Radio } from "@base-ui/react/radio";
import { RiCheckLine } from "@remixicon/react";
import { useEffect, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { FormField } from "#/components/form/form-field/form-field.tsx";
import { Input } from "#/components/ui/input.tsx";
import { RadioGroup } from "#/components/ui/radio-group.tsx";
import { Tooltip, TooltipContent, TooltipTrigger } from "#/components/ui/tooltip.tsx";
import { useAppearance } from "#/hooks/use-appearance.ts";
import type { useChangeAppearance } from "#/hooks/use-change-appearance.ts";
import { BRAND_PRESETS } from "#/lib/constants/appearance.constants.ts";
import { brandColorSchema } from "@tenon/contracts/schemas";

type BrandColorFieldProps = Pick<
  ReturnType<typeof useChangeAppearance>,
  "changeAppearance" | "previewChange" | "commitPreview"
> & { isReloadRequired: boolean; isContinuousReadOnly: boolean };

// Invalid hex stays a local draft; colour dragging uses the panel's single continuous operation.
export function BrandColorField({
  changeAppearance,
  previewChange,
  commitPreview,
  isReloadRequired,
  isContinuousReadOnly,
}: BrandColorFieldProps) {
  const { t } = useTranslation(["common"]);
  const { appearance, colors, isChanging } = useAppearance();
  const id = useId();
  const colorRef = useRef<HTMLInputElement>(null);
  const [hex, setHex] = useState(appearance.brandColor.toUpperCase());
  const [isInvalid, setIsInvalid] = useState(false);
  const [previousBrand, setPreviousBrand] = useState(appearance.brandColor);
  if (previousBrand !== appearance.brandColor) {
    setPreviousBrand(appearance.brandColor);
    setHex(appearance.brandColor.toUpperCase());
    setIsInvalid(false);
  }
  useEffect(() => {
    // React maps colour input to synthetic change; native change is the picker commit signal.
    const input = colorRef.current;
    const commit = () => void commitPreview();
    input?.addEventListener("change", commit);
    return () => input?.removeEventListener("change", commit);
  }, [commitPreview]);

  // Accept pasted six-digit hex, then use the contract's canonical lowercase value.
  function commitHex() {
    const value = hex.trim().replace(/^#?/, "#").toLowerCase();
    const parsed = brandColorSchema.safeParse(value);
    setIsInvalid(!parsed.success);
    if (parsed.success) {
      setHex(parsed.data.toUpperCase());
      if (parsed.data !== appearance.brandColor) {
        void changeAppearance({ brandColor: parsed.data }, { kind: "fade" });
      }
    }
  }

  return (
    <FormField label={t("settings.brandColor")} labelId={`${id}-brand`} required={false} isGroup>
      <RadioGroup
        aria-labelledby={`${id}-brand`}
        className="flex flex-wrap gap-1.5"
        value={appearance.brandColor}
        disabled={isReloadRequired}
        readOnly={isChanging}
        aria-disabled={isChanging || isReloadRequired}
        onValueChange={(value) =>
          void changeAppearance({ brandColor: brandColorSchema.parse(value) }, { kind: "fade" })
        }
      >
        {BRAND_PRESETS.map((preset) => (
          <Tooltip key={preset.id}>
            <Radio.Root
              value={preset.hex}
              nativeButton
              render={
                <TooltipTrigger
                  render={<button type="button" aria-label={t(`settings.${preset.id}`)} />}
                />
              }
              className="settings-swatch"
              style={{ color: preset.hex }}
            >
              <span className="settings-swatch-color" aria-hidden="true">
                <RiCheckLine className="size-4.5" />
              </span>
            </Radio.Root>
            <TooltipContent>{t(`settings.${preset.id}`)}</TooltipContent>
          </Tooltip>
        ))}
      </RadioGroup>
      <div className="flex items-center gap-3">
        <input
          data-form-color-accessory=""
          ref={colorRef}
          type="color"
          aria-label={t("settings.customColor")}
          value={appearance.brandColor}
          disabled={isReloadRequired}
          aria-disabled={isContinuousReadOnly || isReloadRequired}
          className="settings-color-input"
          onInput={(event) => previewChange({ brandColor: event.currentTarget.value })}
          onBlur={() => void commitPreview()}
        />
        <FormField
          label={t("settings.hex")}
          required
          invalid={isInvalid}
          className="min-w-0 flex-1 [&>.tenon-form-control-group]:col-span-full [&>.tenon-form-label]:sr-only"
        >
          <Input
            required
            value={hex}
            disabled={isReloadRequired}
            readOnly={isChanging}
            aria-disabled={isChanging || isReloadRequired}
            spellCheck={false}
            autoComplete="off"
            className="h-10 font-mono focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:h-11"
            aria-describedby={isInvalid ? `${id}-error` : undefined}
            onChange={(event) => {
              setHex(event.currentTarget.value);
              setIsInvalid(false);
            }}
            onBlur={commitHex}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                commitHex();
              }
            }}
          />
        </FormField>
      </div>
      {isInvalid && (
        <p id={`${id}-error`} className="text-xs text-destructive" role="alert">
          {t("settings.invalidHex")}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-xs text-muted-foreground">
        <span>{t("settings.actualColor")}</span>
        {(["light", "dark"] as const).map((mode) => (
          <span key={mode} className="inline-flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className="size-3 rounded-full"
              style={{ background: colors.css[mode] }}
            />
            {t(`appearance.${mode}`)}{" "}
            <span className="font-mono">{colors.actual[mode].toUpperCase()}</span>
          </span>
        ))}
      </div>
      {(colors.isAdjusted.light || colors.isAdjusted.dark) && (
        <p className="text-xs text-muted-foreground">{t("settings.adjusted")}</p>
      )}
    </FormField>
  );
}
