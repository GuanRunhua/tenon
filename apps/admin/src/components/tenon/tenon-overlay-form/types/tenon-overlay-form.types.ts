import type { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import type {
  FormAsyncValidateOrFn,
  FormValidateOrFn,
  ReactFormExtendedApi,
} from "@tanstack/react-form";
import type { ReactNode } from "react";

import type { TenonFormConfig } from "#/components/tenon/tenon-form/hooks/use-tenon-form-config.ts";
import type { TenonFormInstance } from "#/components/tenon/tenon-form/tenon-form.tsx";
import type {
  TenonFormOptions,
  TenonManagedSubmitMeta,
} from "#/components/tenon/tenon-form/types/tenon-form-feedback.types.ts";
import type { TenonFormMembers } from "#/components/tenon/tenon-form/types/tenon-form-members.types.ts";

// The container an overlay form is created for.
export type TenonOverlayKind = "dialog" | "drawer";

declare const TENON_OVERLAY_FORM: unique symbol;
// Type-only mark of the container an overlay form was created for and whether it was created with
// onSubmit. The form's runtime registration holds the same two facts.
export type TenonOverlayBrand<Kind extends TenonOverlayKind, HasSubmit extends boolean> = {
  readonly [TENON_OVERLAY_FORM]: { kind: Kind; hasSubmit: HasSubmit };
};

// useTenonForm's options for an overlay form: an editable overlay requires onSubmit, and a
// whole-form readOnly one is created without it.
export type TenonOverlayFormOptions<
  Model,
  OnMount extends undefined | FormValidateOrFn<Model>,
  OnChange extends undefined | FormValidateOrFn<Model>,
  OnChangeAsync extends undefined | FormAsyncValidateOrFn<Model>,
  OnBlur extends undefined | FormValidateOrFn<Model>,
  OnBlurAsync extends undefined | FormAsyncValidateOrFn<Model>,
  OnSubmit extends undefined | FormValidateOrFn<Model>,
  OnSubmitAsync extends undefined | FormAsyncValidateOrFn<Model>,
  OnDynamic extends undefined | FormValidateOrFn<Model>,
  OnDynamicAsync extends undefined | FormAsyncValidateOrFn<Model>,
  OnServer extends undefined | FormAsyncValidateOrFn<Model>,
  Data,
  HasSubmit extends boolean,
> = TenonFormOptions<
  Model,
  OnMount,
  OnChange,
  OnChangeAsync,
  OnBlur,
  OnBlurAsync,
  OnSubmit,
  OnSubmitAsync,
  OnDynamic,
  OnDynamicAsync,
  OnServer,
  Data
> &
  (HasSubmit extends true
    ? {
        onSubmit: NonNullable<
          TenonFormOptions<
            Model,
            OnMount,
            OnChange,
            OnChangeAsync,
            OnBlur,
            OnBlurAsync,
            OnSubmit,
            OnSubmitAsync,
            OnDynamic,
            OnDynamicAsync,
            OnServer,
            Data
          >["onSubmit"]
        >;
      }
    : { onSubmit?: undefined });

// The form an overlay hook returns: useTenonForm's native form with managed metadata and attached
// members, plus its container brand.
export type TenonOverlayForm<
  Model,
  OnMount extends undefined | FormValidateOrFn<Model>,
  OnChange extends undefined | FormValidateOrFn<Model>,
  OnChangeAsync extends undefined | FormAsyncValidateOrFn<Model>,
  OnBlur extends undefined | FormValidateOrFn<Model>,
  OnBlurAsync extends undefined | FormAsyncValidateOrFn<Model>,
  OnSubmit extends undefined | FormValidateOrFn<Model>,
  OnSubmitAsync extends undefined | FormAsyncValidateOrFn<Model>,
  OnDynamic extends undefined | FormValidateOrFn<Model>,
  OnDynamicAsync extends undefined | FormAsyncValidateOrFn<Model>,
  OnServer extends undefined | FormAsyncValidateOrFn<Model>,
  Data,
  Kind extends TenonOverlayKind,
  HasSubmit extends boolean,
> = ReactFormExtendedApi<
  Model,
  OnMount,
  OnChange,
  OnChangeAsync,
  OnBlur,
  OnBlurAsync,
  OnSubmit,
  OnSubmitAsync,
  OnDynamic,
  OnDynamicAsync,
  OnServer,
  TenonManagedSubmitMeta<Data>
> &
  TenonFormMembers<
    Model,
    OnMount,
    OnChange,
    OnChangeAsync,
    OnBlur,
    OnBlurAsync,
    OnSubmit,
    OnSubmitAsync,
    OnDynamic,
    OnDynamicAsync,
    OnServer,
    TenonManagedSubmitMeta<Data>
  > &
  TenonOverlayBrand<Kind, HasSubmit>;

// The native members an overlay reads besides TenonForm's semantic root: the dirty state of its
// discard rule, and field and form-level validation for revealErrorsOnOpen.
export type TenonOverlayShellForm<Model> = TenonFormInstance<Model> & {
  state: { isDirty: boolean; isDefaultValue: boolean; isValid: boolean };
  validateAllFields: (cause: "submit") => Promise<unknown>;
  validate: (cause: "submit") => unknown;
};

// The form a container of one kind accepts: only that kind's overlay form, and one created without
// onSubmit only for a whole-form readOnly overlay.
export type TenonOverlayFormBinding<Model, Kind extends TenonOverlayKind> =
  | { form: TenonOverlayShellForm<Model> & TenonOverlayBrand<Kind, true>; readOnly?: boolean }
  | { form: TenonOverlayShellForm<Model> & TenonOverlayBrand<Kind, false>; readOnly: true };

// How a container's accepted close ends its interaction: a completed submission, or a dismissal
// through Cancel, the close button, Escape, the backdrop or requestClose.
export type TenonOverlayCloseReason = "completed" | "dismissed";

// The contract between an overlay container and whatever opened its interaction. The opener owns
// the open state, the ending and retirement; the container reports its decisions to it.
export type TenonOverlayInteraction = {
  // Whether the overlay is shown; it turns false once the opener accepts an ending.
  open: boolean;
  // Ends the interaction with the container's accepted close.
  acceptClose: (reason: TenonOverlayCloseReason) => void;
  // The overlay finished its exit after open turned false.
  exitComplete: () => void;
  // Whether the opener retired the interaction, such as on a route change. A retired interaction
  // never reclaims focus.
  isRetired: () => boolean;
};

// What renderActions arranges: the default action nodes, already guarded, and the guarded actions
// for business buttons. Submit and Reset are null in a whole-form readOnly overlay.
export type TenonOverlayFormActions<Model> = {
  cancel: ReactNode;
  submit: ReactNode;
  reset: ReactNode;
  // Settles once the owned submission ends; a refused or blocked submission settles normally.
  submitAction: () => Promise<void>;
  // Whether the semantic Reset ran.
  resetAction: () => boolean;
  // Whether the close was accepted, after any discard decision.
  requestClose: () => Promise<boolean>;
  pending: boolean;
  form: TenonOverlayShellForm<Model>;
};

// The props both containers share; only their presentation differs.
export type TenonOverlayFormProps<Model, Kind extends TenonOverlayKind> = TenonOverlayFormBinding<
  Model,
  Kind
> & {
  title: ReactNode;
  description?: ReactNode;
  // Blocks editing, submission and Reset; a guarded close stays available.
  disabled?: boolean;
  // Form presentation; the overlay's own readOnly and disabled govern its workflow.
  formConfig?: Omit<TenonFormConfig, "readOnly" | "disabled" | "stepperOrientation">;
  submitLabel?: ReactNode;
  cancelLabel?: ReactNode;
  showReset?: boolean;
  resetLabel?: ReactNode;
  // Business eligibility for submission, computed in the wrapper.
  submitDisabled?: boolean;
  // The owned submit button's tone, such as a pale red Save for a destructive reset.
  submitTone?: "destructive";
  // Replaces the kind's fixed copy in the unconfirmed-write warning and adds a recovery action. A
  // wrapper that locks sets its own submitDisabled.
  unconfirmedFeedback?: { message: ReactNode; recovery?: ReactNode };
  // What a save returning false leaves to show, such as one-time credentials. While present it
  // replaces the form and clears its native values, and the footer holds one Done action whose
  // close never prompts. Nullish or false means absent, so `issued && <Slip />` works.
  resultContent?: ReactNode;
  discardTitle?: ReactNode;
  discardDescription?: ReactNode;
  renderActions?: (actions: TenonOverlayFormActions<NoInfer<Model>>) => ReactNode;
  // Runs field and form-level validation once the fields mount and reveals existing errors.
  revealErrorsOnOpen?: boolean;
  initialFocus?: DialogPrimitive.Popup.Props["initialFocus"];
  // Business return focus; a retired or interrupted interaction never applies it.
  finalFocus?: DialogPrimitive.Popup.Props["finalFocus"];
  // Wider exceptions, such as a larger editor. A drawer sets its width property instead of a width
  // utility, such as `[--tenon-drawer-form-width:40rem]`.
  className?: string;
  children: ReactNode;
};
