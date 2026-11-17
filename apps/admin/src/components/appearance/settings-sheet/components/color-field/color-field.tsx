import { Radio } from "@base-ui/react/radio";
import { RiCheckLine } from "@remixicon/react";
import { cn } from "cn";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { FormField } from "#/components/form/form-field/form-field.tsx";
import { useTenonConfig } from "#/components/tenon/tenon-config-provider/hooks/use-tenon-config.ts";
import { Button } from "#/components/ui/button.tsx";
import { Checkbox } from "#/components/ui/checkbox.tsx";
import { Input } from "#/components/ui/input.tsx";
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "#/components/ui/popover.tsx";
import { RadioGroup } from "#/components/ui/radio-group.tsx";
import { Tooltip, TooltipContent, TooltipTrigger } from "#/components/ui/tooltip.tsx";
import type { usePreferenceEditor } from "#/hooks/use-preference-editor.ts";
import { usePreferences } from "#/hooks/use-preferences.ts";
import { BRAND_PRESETS } from "#/lib/constants/appearance.constants.ts";
import { deriveConfigColors } from "#/lib/utils/tenon-config.util.ts";
import { brandColorSchema } from "@tenon/contracts/schemas";

import { useSettingsPanel } from "../../hooks/use-settings-panel.ts";
import { SettingsRow } from "../settings-row/settings-row.tsx";

export type ColorPreference = "primary" | "info" | "success" | "warning" | "error";
const COLOR_LABELS = {
  primary: "brandColor",
  info: "infoColor",
  success: "successColor",
  warning: "warningColor",
  error: "errorColor",
} as const;
type ColorFieldProps = Pick<
  ReturnType<typeof usePreferenceEditor>,
  "update" | "preview" | "commit"
> & {
  isReloadRequired: boolean;
  isContinuousReadOnly: boolean;
  colorKey: ColorPreference;
  draftEpoch: number;
  isUnavailable?: boolean;
};

// A swatch paints with currentColor, which carries its preset colour from the inline style.
const SWATCH_CLASS = cn(
  "group/swatch grid size-10 flex-none place-items-center rounded-full p-1 pointer-coarse:size-tn-touch-fluid data-disabled:opacity-45",
  "data-checked:outline-2 data-checked:-outline-offset-1 data-checked:outline-current",
  // Keyboard focus takes over the checked ring, which forced colours draw in Highlight.
  "focus-visible:outline-2 focus-visible:outline-offset-2! focus-visible:outline-ring! forced-colors:data-checked:outline-[Highlight]!",
);

// Invalid hex stays a local draft; colour dragging uses the panel's single continuous operation.
export function ColorField({
  update,
  preview,
  commit,
  isReloadRequired,
  isContinuousReadOnly,
  colorKey,
  draftEpoch,
  isUnavailable = false,
}: ColorFieldProps) {
  const { isActive } = useSettingsPanel();
  const { t } = useTranslation(["common"]);
  const preferences = usePreferences((state) => state.preferences);
  const isChanging = usePreferences((state) => state.isChanging);
  const config = useTenonConfig();
  const colors = config.derived.colors[colorKey];
  // The picker compares both modes while the public facade describes only the current mode.
  const pairedColors = useMemo(() => deriveConfigColors(config)[colorKey], [config, colorKey]);
  const raw = preferences.tokens.colors[colorKey];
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
    const handleCommit = () => void commit();
    input?.addEventListener("change", handleCommit);
    return () => input?.removeEventListener("change", handleCommit);
  }, [commit]);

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
        void update({ tokens: { colors: { [colorKey]: parsed.data } } }, { kind: "fade" });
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
    void update({ tokens: { colors: { [colorKey]: color } } }, { kind: "fade" });
  }
  function previewColor(value: string) {
    if (isContinuousReadOnly || isDisabled) {
      return;
    }
    const color = brandColorSchema.parse(value);
    setHex(color.toUpperCase());
    setIsInvalid(false);
    preview({ tokens: { colors: { [colorKey]: color } } });
  }
  const label = t(`settings.${COLOR_LABELS[colorKey]}`);
  const error = `${t("settings.invalidHex")} ${t("settings.hexDraftNotSaved")}`;
  return (
    <SettingsRow
      label={label}
      note={isUnavailable ? t("settings.infoFollowingNote") : undefined}
      error={isInvalid && !isOpen ? error : undefined}
      extra={
        colorKey === "info" ? (
          // On coarse pointers the 1.25rem info button's 44px target and the 1rem checkbox's target
          // meet without overlapping: half of each target, less the two half drawings and the 0.25rem gap.
          <label className="ml-1.5 inline-flex items-center gap-1.5 text-xs text-muted-foreground pointer-coarse:ml-[calc(var(--spacing-tn-touch)/2+var(--spacing-tn-touch-fluid)/2-1.375rem)] pointer-coarse:min-h-tn-touch">
            <Checkbox
              nativeButton
              render={<button type="button" aria-label={t("settings.isInfoFollowingPrimary")} />}
              checked={preferences.tokens.colorPolicy.isInfoFollowingPrimary}
              readOnly={isChanging}
              disabled={isReloadRequired}
              onCheckedChange={(checked) =>
                void update(
                  { tokens: { colorPolicy: { isInfoFollowingPrimary: checked } } },
                  { kind: "immediate" },
                )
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
              void commit();
            }
          }}
        >
          <PopoverTrigger
            disabled={isDisabled}
            render={
              <Button
                type="button"
                variant="outline"
                className="size-8 rounded-[min(8px,var(--radius))] p-0.75 data-invalid:border-tn-error-solid! data-invalid:outline-2 data-invalid:outline-offset-2 data-invalid:outline-tn-error-solid data-invalid:outline-solid"
                aria-label={`${label} ${colors.actualHex.toUpperCase()}`}
                aria-describedby={describedBy}
                data-invalid={isInvalid ? "" : undefined}
              />
            }
          >
            <span
              aria-hidden="true"
              className="block size-6 rounded-[min(5px,var(--radius))]"
              style={{ background: colors.actualHex }}
            />
          </PopoverTrigger>
          <PopoverContent
            keepMounted
            inert={!isOpen}
            initialFocus={hexRef}
            className="max-h-(--available-height) w-[min(18rem,calc(100vw-48px))] overflow-auto"
            align="end"
          >
            <PopoverTitle>{label}</PopoverTitle>
            {colorKey === "primary" && (
              <RadioGroup
                aria-label={t(`settings.${COLOR_LABELS[colorKey]}`)}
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
                      className={SWATCH_CLASS}
                      style={{ color: preset.hex }}
                    >
                      <span
                        className="grid size-full place-items-center rounded-full bg-current forced-colors:border forced-colors:border-[ButtonText]"
                        aria-hidden="true"
                      >
                        <RiCheckLine className="size-4.5 text-neutral-50 opacity-0 group-data-checked/swatch:opacity-100" />
                      </span>
                    </Radio.Root>
                    <TooltipContent>{t(`settings.${preset.id}`)}</TooltipContent>
                  </Tooltip>
                ))}
              </RadioGroup>
            )}
            <div className="flex items-center gap-3">
              <input
                ref={colorRef}
                type="color"
                aria-label={t("settings.customRoleColor", {
                  role: t(`settings.${COLOR_LABELS[colorKey]}`),
                })}
                value={raw}
                disabled={isDisabled}
                aria-disabled={isContinuousReadOnly || isDisabled}
                className="settings-color-input size-10 rounded-lg border border-input p-1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring pointer-coarse:size-tn-touch-fluid"
                onInput={(event) => previewColor(event.currentTarget.value)}
                onBlur={() => void commit()}
              />
              <FormField
                label={t("settings.hex")}
                accessibleLabel={t("settings.roleHex", {
                  role: t(`settings.${COLOR_LABELS[colorKey]}`),
                })}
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
                  className="font-mono"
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
              <p id={`${id}-error`} className="text-xs text-tn-error-fg" role="alert">
                {error}
              </p>
            )}
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-xs text-muted-foreground">
              <span>
                {t("settings.originalColor")} <span className="font-mono">{raw.toUpperCase()}</span>
              </span>
              <span>
                {t("settings.recommendedColor")}{" "}
                <span className="font-mono">{colors.recommendedHex.toUpperCase()}</span>
              </span>
              <span>{t("settings.actualColor")}</span>
              {(["light", "dark"] as const).map((mode) => (
                <span key={mode} className="inline-flex items-center gap-1.5">
                  <span
                    aria-hidden="true"
                    className="size-3 rounded-full"
                    style={{ background: pairedColors.css[mode] }}
                  />
                  {t(`appearance.${mode}`)}{" "}
                  <span className="font-mono">{pairedColors.actual[mode].toUpperCase()}</span>
                </span>
              ))}
            </div>
            {(pairedColors.isAdjusted.light || pairedColors.isAdjusted.dark) && (
              <p className="text-xs text-muted-foreground">{t("settings.adjusted")}</p>
            )}
          </PopoverContent>
        </Popover>
      )}
    </SettingsRow>
  );
}
