import { RiCloseLine } from "@remixicon/react";
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { Badge } from "#/components/ui/badge.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Input } from "#/components/ui/input.tsx";

import type { FieldValidity } from "../../factories/field-validity.factory.ts";
import { useTenonFormDraft } from "../../hooks/use-tenon-form-draft.ts";
import type { TenonFormFieldBinding } from "../../types/tenon-form-fields.types.ts";
import type { TagFieldName, TenonFormTagInputProps } from "../../types/tenon-form-tag.types.ts";
import { isTagFieldValue } from "../../utils/field-value.util.ts";
import {
  createTagBatch,
  getTagConditions,
  getTagEntries,
  readTags,
} from "../../utils/tag-value.util.ts";
import type { TenonControlAssociations } from "../tenon-form-field/tenon-form-field.tsx";

type TagHit = { values: readonly string[]; indices: number[] };

// One native array field backs the editor; pending spelling and duplicate feedback stay local.
export function TenonFormTagInput<Model, Name extends TagFieldName<Model>>({
  field,
  controlProps,
  validity,
  allowClear = false,
  placeholder,
  autoFocus,
  feedbackTone = "warning",
}: TenonFormTagInputProps & {
  field: TenonFormFieldBinding<Model, Name> & { store: object; form: { store: object } };
  controlProps: TenonControlAssociations;
  validity: Pick<FieldValidity, "setDraft" | "getDraft" | "publish">;
}) {
  const { t } = useTranslation(["common"]);
  const [text, setText] = useState("");
  const [status, setStatus] = useState<{ added: number; skipped: number } | null>(null);
  const [isFocused, setIsFocused] = useState(false);
  const [isComposing, setIsComposing] = useState(false);
  const composing = useRef(false);
  const [hit, setHit] = useState<TagHit | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const feedbackId = useId();
  const values = readTags(field.state.value);
  const conditions = getTagConditions(values);
  const editable = !controlProps.disabled;
  const { setDraft, getDraft, publish } = validity;
  const handleBlur = field.handleBlur;
  const notifyDraft = useTenonFormDraft(field, {
    hasDraft: () => editable && getDraft().trim() !== "",
    reportDraft: () => publish(true),
    getError: () => (editable && getDraft().trim() !== "" ? t("form.tags.pending") : undefined),
  });

  // Departure never commits text; native registration and structural permission outlive this view.
  const clearLocal = useCallback(() => {
    const previous = getDraft();
    setDraft("");
    if (previous !== "") {
      notifyDraft();
    }
    setText("");
    setStatus(null);
    setHit(null);
    composing.current = false;
    setIsComposing(false);
  }, [setDraft, getDraft, notifyDraft]);
  useEffect(() => {
    const retire = () => clearLocal();
    const hide = () => {
      if (document.visibilityState === "hidden") {
        retire();
      }
    };
    window.addEventListener("blur", retire);
    window.addEventListener("pagehide", retire);
    document.addEventListener("visibilitychange", hide);
    return () => {
      window.removeEventListener("blur", retire);
      window.removeEventListener("pagehide", retire);
      document.removeEventListener("visibilitychange", hide);
      setDraft("");
    };
  }, [setDraft, clearLocal]);

  // The group delegates blank pointer space to its real input; keyboard users reach that input normally.
  useEffect(() => {
    const element = root.current;
    const focusInput = (event: PointerEvent) => {
      if (editable && event.target === element && !window.getSelection()?.toString()) {
        event.preventDefault();
        input.current?.focus();
      }
    };
    const leaveComposite = (event: FocusEvent) => {
      if (!element?.contains(event.relatedTarget instanceof Node ? event.relatedTarget : null)) {
        clearLocal();
        handleBlur();
      }
    };
    element?.addEventListener("pointerdown", focusInput);
    element?.addEventListener("focusout", leaveComposite);
    return () => {
      element?.removeEventListener("pointerdown", focusInput);
      element?.removeEventListener("focusout", leaveComposite);
    };
  }, [editable, clearLocal, handleBlur]);

  // An effect belongs to the exact canonical occurrence snapshot, never a replacement at its index.
  useLayoutEffect(() => {
    if (!hit || hit.values !== values) {
      return;
    }
    const animations: Animation[] = [];
    if (!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      for (const index of hit.indices) {
        const chip = root.current?.querySelector<HTMLElement>(`[data-tag-index="${index}"]`);
        if (chip?.animate) {
          animations.push(
            chip.animate(
              [
                { transform: "scale(1)", offset: 0 },
                { transform: "scale(1.11)", offset: 0.4 },
                { transform: "scale(.98)", offset: 0.75 },
                { transform: "scale(1)", offset: 1 },
              ],
              { duration: 600, easing: "ease-in-out" },
            ),
          );
        }
      }
    }
    const timer = window.setTimeout(() => setHit(null), 600);
    return () => {
      window.clearTimeout(timer);
      for (const animation of animations) {
        animation.cancel();
      }
    };
  }, [hit, values]);

  // The public name gate and the payload check together establish a safe generic array write.
  function write(next: string[]) {
    if (editable && isTagFieldValue<Model, Name>(next)) {
      field.handleChange(next);
    }
  }
  // Confirmation appends once and targets only preexisting duplicate occurrences.
  function confirm(candidates: readonly string[], batch = false) {
    const result = createTagBatch(values, candidates);
    clearLocal();
    let snapshot = values;
    if (result.additions.length) {
      const next = [...values, ...result.additions];
      write(next);
      snapshot = next;
    }
    if (result.skipped || (batch && result.additions.length)) {
      setStatus({ added: result.additions.length, skipped: result.skipped });
    }
    const indices = values.flatMap((value, index) =>
      result.duplicateValues.has(value) ? [index] : [],
    );
    if (indices.length) {
      // Read the own write echo so a pasted append and its preexisting hits share one snapshot.
      setHit({ values: snapshot, indices });
    }
    input.current?.focus();
  }
  // Focus the stable input before removing focused DOM so composite blur cannot discard the draft.
  function remove(index: number, focusNeighbor = false) {
    input.current?.focus();
    write(values.filter((_, position) => position !== index));
    setHit(null);
    queueMicrotask(() => {
      const neighbor = focusNeighbor
        ? root.current?.querySelector<HTMLElement>(
            `[data-tag-index="${Math.min(index, values.length - 2)}"]`,
          )
        : undefined;
      (neighbor ?? input.current)?.focus();
    });
  }
  let message = "";
  if (status) {
    message = status.added === 0 ? t("form.tags.exists") : t("form.tags.batch", status);
  } else if (isFocused && editable && !isComposing && text.trim()) {
    message = t("form.tags.enter");
  }
  const structural = conditions.map((condition) => t(`form.tags.${condition}`)).join(" · ");
  const describedBy =
    [controlProps["aria-describedby"], message || structural ? feedbackId : undefined]
      .filter(Boolean)
      .join(" ") || undefined;
  return (
    <div className="tenon-form-tag-input" data-tone={feedbackTone}>
      <div
        ref={root}
        role="group"
        aria-labelledby={controlProps["aria-labelledby"]}
        aria-describedby={describedBy}
        data-invalid={controlProps["aria-invalid"]}
        aria-disabled={controlProps.disabled}
        data-slot="tag-input"
      >
        <div role="list" aria-label={t("form.tags.list")} className="contents">
          {getTagEntries(values).map(({ value, key, isDuplicate, isBlank }, index) => (
            <Badge
              role="listitem"
              key={key}
              variant="secondary"
              data-slot="tag-chip"
              data-tag-index={index}
              data-anomaly={isBlank || isDuplicate}
              data-rejected={hit?.values === values && hit.indices.includes(index)}
              tabIndex={editable ? 0 : undefined}
              onKeyDown={(event) => {
                if (event.nativeEvent.isComposing || composing.current || !editable) {
                  return;
                }
                if (event.key === "Backspace" || event.key === "Delete") {
                  event.preventDefault();
                  event.stopPropagation();
                  remove(index, true);
                } else if (event.key === "Escape") {
                  event.preventDefault();
                  event.stopPropagation();
                  input.current?.focus();
                }
              }}
            >
              <span className="min-w-0 wrap-anywhere whitespace-pre-wrap">
                {value.trim() === "" ? t("form.tags.empty") : value}
              </span>
              {isDuplicate && (
                <span className="text-xs font-normal">{t("form.tags.repeated")}</span>
              )}
              {editable && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  data-tag-remove=""
                  aria-label={t("form.tags.remove", {
                    value: value.trim() === "" ? t("form.tags.empty") : value,
                  })}
                  onClick={() => remove(index)}
                >
                  <RiCloseLine aria-hidden="true" />
                </Button>
              )}
            </Badge>
          ))}
        </div>
        <Input
          {...controlProps}
          ref={input}
          required={false}
          aria-describedby={describedBy}
          data-slot="tag-input-control"
          // The tag box is the control and takes the field height; the text input inside it does not.
          className="min-h-auto"
          value={text}
          placeholder={placeholder}
          autoFocus={autoFocus}
          onFocus={() => setIsFocused(true)}
          onBlur={() => setIsFocused(false)}
          onChange={(event) => {
            const next = event.currentTarget.value;
            const previous = getDraft();
            setText(next);
            setDraft(next);
            setStatus(null);
            if (previous !== next) {
              notifyDraft();
            }
          }}
          onCompositionStart={() => {
            composing.current = true;
            setIsComposing(true);
          }}
          onCompositionEnd={() => {
            composing.current = false;
            setIsComposing(false);
          }}
          onKeyDown={(event) => {
            if (!editable) {
              return;
            }
            if (composing.current || event.nativeEvent.isComposing || event.keyCode === 229) {
              if (event.key === "Enter") {
                event.preventDefault();
              }
              if (event.key === "Enter" || event.key === "Escape") {
                event.stopPropagation();
              }
              return;
            }
            if (event.key === "Enter" && text !== "") {
              event.preventDefault();
              event.stopPropagation();
              confirm([text]);
            } else if (event.key === "Escape" && text !== "") {
              event.preventDefault();
              event.stopPropagation();
              clearLocal();
            } else if (event.key === "Backspace" && text === "" && values.length) {
              event.preventDefault();
              remove(values.length - 1);
            }
          }}
          onPaste={(event) => {
            const pasted = event.clipboardData.getData("text");
            if (!editable || composing.current || !/[\r\n]/.test(pasted)) {
              return;
            }
            event.preventDefault();
            const start = event.currentTarget.selectionStart ?? text.length;
            const end = event.currentTarget.selectionEnd ?? start;
            confirm(`${text.slice(0, start)}${pasted}${text.slice(end)}`.split(/\r\n|\r|\n/), true);
          }}
        />
        {editable && allowClear && (values.length > 0 || text !== "") && (
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            aria-label={t("form.tags.clear")}
            onClick={() => {
              clearLocal();
              if (values.length) {
                write([]);
              }
              input.current?.focus();
            }}
          >
            <RiCloseLine aria-hidden="true" />
          </Button>
        )}
      </div>
      {(message || structural) && (
        <div
          id={feedbackId}
          className="mt-2 text-sm"
          data-tag-feedback=""
          data-operation={Boolean(status)}
        >
          {message && (
            <div
              role={status ? "status" : undefined}
              className={status ? "" : "text-muted-foreground"}
            >
              {message}
            </div>
          )}
          {structural && <div>{structural}</div>}
        </div>
      )}
    </div>
  );
}
