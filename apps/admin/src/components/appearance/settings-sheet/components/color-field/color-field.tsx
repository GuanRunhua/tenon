import { Radio } from "@base-ui/react/radio";
import { RiCheckLine } from "@remixicon/react";
import { useEffect, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { FormField } from "#/components/form/form-field/form-field.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Checkbox } from "#/components/ui/checkbox.tsx";
import { Input } from "#/components/ui/input.tsx";
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "#/components/ui/popover.tsx";
import { RadioGroup } from "#/components/ui/radio-group.tsx";
import { Tooltip, TooltipContent, TooltipTrigger } from "#/components/ui/tooltip.tsx";
import { useAppearance } from "#/hooks/use-appearance.ts";
import type { useChangeAppearance } from "#/hooks/use-change-appearance.ts";
import { BRAND_PRESETS } from "#/lib/constants/appearance.constants.ts";
import { brandColorSchema } from "@tenon/contracts/schemas";

import { useSettingsPanel } from "../../hooks/use-settings-panel.ts";
import { SettingsRow } from "../settings-row/settings-row.tsx";

export type ColorPreference =
  | "brandColor"
  | "infoColor"
  | "successColor"
  | "warningColor"
  | "errorColor";
type ColorFieldProps = Pick<
  ReturnType<typeof useChangeAppearance>,
  "changeAppearance" | "previewChange" | "commitPreview"
> & {
  isReloadRequired: boolean;
  isContinuousReadOnly: boolean;
  colorKey: ColorPreference;
  draftEpoch: number;
  isUnavailable?: boolean;
};

// Invalid hex stays a local draft; colour dragging uses the panel's single continuous operation.
export function ColorField({
  changeAppearance,
  previewChange,
  commitPreview,
  isReloadRequired,
  isContinuousReadOnly,
  colorKey,
  draftEpoch,
  isUnavailable = false,
}: ColorFieldProps) {
  const { isActive } = useSettingsPanel();
  const { t } = useTranslation(["common"]);
  const { appearance, roles, isDark, isChanging } = useAppearance();
  const role = {
    brandColor: "primary",
    infoColor: "info",
    successColor: "success",
    warningColor: "warning",
    errorColor: "error",
  } as const;
  const colors = roles[role[colorKey]];
  const raw = appearance[colorKey];
  const isDisabled = isReloadRequired || isUnavailable;
  const id = useId();
  const [isOpen, setIsOpen] = useState(false);
  const hexRef = useRef<HTMLInputElement>(null);
  if (!isActive && isOpen) {
    setIsOpen(false);
  }
  const colorRef = useRef<HTMLInputElement>(null);
  const [hex, setHex] = useState(raw.toUpperCase());
  const [isInvalid, setIsInvalid] = useState(false);
  const [previousBrand, setPreviousBrand] = useState(raw);
  const [previousEpoch, setPreviousEpoch] = useState(draftEpoch);
  if (previousBrand !== raw || previousEpoch !== draftEpoch) {
    const hasDraft = hex.trim().replace(/^#?/, "#").toLowerCase() !== previousBrand;
    const hasAcknowledgedReset = previousEpoch !== draftEpoch;
    if (hasAcknowledgedReset) {
      setIsOpen(false);
    }
    setPreviousBrand(raw);
    setPreviousEpoch(draftEpoch);
    if (!hasDraft || hasAcknowledgedReset) {
      setHex(raw.toUpperCase());
      setIsInvalid(false);
    }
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
    if (isDisabled || isChanging) {
      return;
    }
    const value = hex.trim().replace(/^#?/, "#").toLowerCase();
    const parsed = brandColorSchema.safeParse(value);
    setIsInvalid(!parsed.success);
    if (parsed.success) {
      setHex(parsed.data.toUpperCase());
      if (parsed.data !== raw) {
        void changeAppearance({ [colorKey]: parsed.data }, { kind: "fade" });
      }
    }
  }

  function chooseColor(value: unknown) {
    if (isChanging || isDisabled) {
      return;
    }
    const color = brandColorSchema.parse(value);
    setHex(color.toUpperCase());
    setIsInvalid(false);
    void changeAppearance({ [colorKey]: color }, { kind: "fade" });
  }
  function previewColor(value: string) {
    if (isContinuousReadOnly || isDisabled) {
      return;
    }
    const color = brandColorSchema.parse(value);
    setHex(color.toUpperCase());
    setIsInvalid(false);
    previewChange({ [colorKey]: color });
  }
  const label = t(`settings.${colorKey}`);
  const mode = isDark ? "dark" : "light";
  const error = `${t("settings.invalidHex")} ${t("settings.hexDraftNotSaved")}`;
  return (
    <SettingsRow
      label={label}
      note={isUnavailable ? t("settings.infoFollowingNote") : undefined}
      error={isInvalid && !isOpen ? error : undefined}
      extra={
        colorKey === "infoColor" ? (
          <label className="settings-follow-primary ml-1.5 inline-flex items-center gap-1.5 text-xs text-muted-foreground">
            <Checkbox
              nativeButton
              render={<button type="button" aria-label={t("settings.isInfoFollowingPrimary")} />}
              checked={appearance.isInfoFollowingPrimary}
              readOnly={isChanging}
              disabled={isReloadRequired}
              onCheckedChange={(checked) =>
                void changeAppearance({ isInfoFollowingPrimary: checked }, { kind: "immediate" })
              }
            />
            {t("settings.followPrimary")}
          </label>
        ) : undefined
      }
    >
      {({ describedBy }) => (
        <Popover
          open={isOpen}
          onOpenChange={(open) => {
            setIsOpen(open);
            if (!open) {
              void commitPreview();
            }
          }}
        >
          <PopoverTrigger
            disabled={isDisabled}
            render={
              <Button
                type="button"
                variant="outline"
                className="settings-color-swatch"
                aria-label={`${label} ${colors.actual[mode].toUpperCase()}`}
                aria-describedby={describedBy}
                data-invalid={isInvalid ? "" : undefined}
              />
            }
          >
            <span aria-hidden="true" style={{ background: colors.css[mode] }} />
          </PopoverTrigger>
          <PopoverContent
            keepMounted
            inert={!isOpen}
            initialFocus={hexRef}
            className="max-h-(--available-height) w-[min(18rem,calc(100vw-48px))] overflow-auto"
            align="end"
          >
            <PopoverTitle>{label}</PopoverTitle>
            {colorKey === "brandColor" && (
              <RadioGroup
                aria-label={t(`settings.${colorKey}`)}
                className="flex flex-wrap gap-1.5"
                value={raw}
                disabled={isDisabled}
                readOnly={isChanging}
                aria-disabled={isChanging || isDisabled}
                onValueChange={chooseColor}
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
            )}
            <div className="flex items-center gap-3">
              <input
                data-form-color-accessory=""
                ref={colorRef}
                type="color"
                aria-label={t("settings.customRoleColor", { role: t(`settings.${colorKey}`) })}
                value={raw}
                disabled={isDisabled}
                aria-disabled={isContinuousReadOnly || isDisabled}
                className="settings-color-input"
                onInput={(event) => previewColor(event.currentTarget.value)}
                onBlur={() => void commitPreview()}
              />
              <FormField
                label={t("settings.hex")}
                accessibleLabel={t("settings.roleHex", { role: t(`settings.${colorKey}`) })}
                required
                invalid={isInvalid}
                className="min-w-0 flex-1 [&>.tenon-form-control-group]:col-span-full [&>.tenon-form-label]:sr-only"
              >
                <Input
                  ref={hexRef}
                  required
                  value={hex}
                  disabled={isDisabled}
                  readOnly={isChanging}
                  aria-disabled={isChanging || isDisabled}
                  spellCheck={false}
                  autoComplete="off"
                  className="h-10 font-mono pointer-coarse:h-11"
                  aria-describedby={[`${id}-commit`, isInvalid ? `${id}-error` : undefined]
                    .filter(Boolean)
                    .join(" ")}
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
            <p id={`${id}-commit`} className="text-xs text-muted-foreground">
              {t("settings.hexCommitNote")}
            </p>
            {isInvalid && (
              <p id={`${id}-error`} className="text-xs text-destructive" role="alert">
                {error}
              </p>
            )}
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-xs text-muted-foreground">
              <span>
                {t("settings.originalColor")} <span className="font-mono">{raw.toUpperCase()}</span>
              </span>
              <span>
                {t("settings.recommendedColor")}{" "}
                <span className="font-mono">{colors.recommended.toUpperCase()}</span>
              </span>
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
          </PopoverContent>
        </Popover>
      )}
    </SettingsRow>
  );
}
