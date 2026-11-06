import type { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { RiCloseLine, RiLoader4Line } from "@remixicon/react";
import { useSelector } from "@tanstack/react-form";
import { cn } from "cn";
import { useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { ReactElement, ReactNode, SyntheticEvent } from "react";
import { useTranslation } from "react-i18next";

import { FormMessage } from "#/components/form/form-message/form-message.tsx";
import {
  TenonFormPresentedFailureContext,
  TenonFormRetentionContext,
  TenonFormStepContext,
  useTenonFormScope,
} from "#/components/tenon/tenon-form/hooks/use-tenon-form-scope.ts";
import type { TenonFormScope } from "#/components/tenon/tenon-form/hooks/use-tenon-form-scope.ts";
import { TenonForm } from "#/components/tenon/tenon-form/tenon-form.tsx";
import type { TenonFormUnsavedChangesWarning } from "#/components/tenon/tenon-form/tenon-form.tsx";
import { runOwnedFormEvent } from "#/components/tenon/tenon-form/utils/owned-form-event.util.ts";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "#/components/ui/alert-dialog.tsx";
import { Button } from "#/components/ui/button.tsx";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "#/components/ui/dialog.tsx";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "#/components/ui/sheet.tsx";
import { PageGuardContext } from "#/hooks/use-page-guard.ts";
import { getErrorMessage, isUnconfirmedWrite } from "#/lib/utils/error-message.util.ts";

import { useTenonOverlayInteraction } from "./hooks/use-tenon-overlay-interaction.ts";
import type {
  TenonOverlayFormActions,
  TenonOverlayFormProps,
  TenonOverlayKind,
  TenonOverlayShellForm,
} from "./types/tenon-overlay-form.types.ts";
import { findOverlayForm } from "./utils/overlay-form-registry.util.ts";

// The overlay chrome per kind: the header and footer stay put while the body scrolls. The parts are
// the primitive's own header and footer slots, and the Dialog body is its explicit body slot, so
// the Dialog appearance recipes reach them as they reach every Dialog.
const PRESENTATION = {
  dialog: {
    container: "TenonDialogForm",
    hook: "useTenonDialogForm",
    popup: "gap-0 overflow-hidden p-0 sm:p-0",
    Header: DialogHeader,
    header: "shrink-0 px-5 pt-5 pr-13 sm:px-6 sm:pt-6 sm:pr-14",
    Title: DialogTitle,
    title: "",
    Description: DialogDescription,
    bodySlot: "dialog-body",
    // The top padding is a property that the body-padding preset also sets, so sticky content
    // can rise through it to the body's edge.
    body: "min-h-0 flex-1 overflow-y-auto px-5 pt-(--dialog-body-padding-top) pb-5 [--dialog-body-padding-top:--spacing(5)] sm:px-6",
    Footer: DialogFooter,
    // The Dialog footer brings its hairline, tint, padding and phone stacking.
    footer: "mx-0 mb-0 shrink-0 sm:mx-0 sm:mb-0 sm:items-center",
    close: "absolute top-2 right-2 pointer-coarse:size-11",
    closeSize: "icon-sm",
    closeIcon: undefined,
    unconfirmed: "form.overlay.dialogWriteUnconfirmed",
  },
  drawer: {
    container: "TenonDrawerForm",
    hook: "useTenonDrawerForm",
    popup: "tenon-drawer-form",
    Header: SheetHeader,
    header: "grid min-h-14 shrink-0 content-center gap-2 border-b pt-4 pr-16 pb-3 pl-5",
    Title: SheetTitle,
    title: "leading-6 font-semibold",
    Description: SheetDescription,
    bodySlot: "sheet-body",
    body: "min-h-0 flex-1 overflow-y-auto p-5",
    Footer: SheetFooter,
    footer:
      "mt-0 shrink-0 flex-col-reverse border-t bg-muted/50 px-5 py-3 sm:flex-row sm:items-center sm:justify-end",
    close: "absolute top-2 right-2 size-10 pointer-coarse:size-11",
    closeSize: "icon",
    closeIcon: "size-4.5",
    unconfirmed: "form.overlay.drawerWriteUnconfirmed",
  },
} as const;
// Footer actions keep the Button default, level with the fields; phones stack them full width,
// primary first.
const ACTION = "w-full pointer-coarse:h-11 sm:w-auto";
// A shown message is its own focus target, with the ring on its box, 16px above the fields.
const MESSAGE = "mb-4 outline-none focus-visible:ring-3 focus-visible:ring-ring/50";
// Page protection for the open overlay's input covers the targets that drop the overlay: a refresh,
// a local replacement or a pathname change. DialogProvider keeps it open across a search-only change.
const OVERLAY_UNSAVED_CHANGES = {
  affects: (target) =>
    target.kind !== "navigation" || target.next.pathname !== target.current.pathname,
} satisfies TenonFormUnsavedChangesWarning;

// Synchronous guards of one mounted overlay. Refusals read them before rendered disabled props and
// portals have caught up.
function createOverlayOwner() {
  let mounted = true;
  let pending = false;
  let closing = false;
  let isRevealClaimed = false;
  let store: object | undefined;
  let discard: Promise<boolean> | undefined;
  let answerDiscard: ((discard: boolean) => void) | undefined;
  let scope: TenonFormScope | undefined;
  return {
    // One interaction keeps one form.
    assertForm(next: object) {
      if (store !== undefined && store !== next) {
        throw new Error("A Tenon overlay keeps one form for its whole interaction");
      }
      store = next;
    },
    mount() {
      mounted = true;
    },
    retire() {
      mounted = false;
    },
    isMounted: () => mounted,
    isPending: () => pending,
    isClosing: () => closing,
    // Editing stays open unless a submission or an accepted close holds the form.
    canEdit: () => mounted && !pending && !closing,
    start() {
      pending = true;
    },
    settle() {
      pending = false;
    },
    close() {
      closing = true;
    },
    getDiscard: () => discard,
    setDiscard(next: Promise<boolean> | undefined) {
      discard = next;
    },
    // The user's answer to the open discard prompt: true discards, false keeps editing.
    askDiscard() {
      return new Promise<boolean>((resolve) => {
        answerDiscard = resolve;
      });
    },
    answerDiscard(isDiscarded: boolean) {
      const resolve = answerDiscard;
      answerDiscard = undefined;
      resolve?.(isDiscarded);
    },
    getScope: () => scope,
    attach(next: TenonFormScope) {
      scope = next;
      return () => {
        if (scope === next) {
          scope = undefined;
        }
      };
    },
    // revealErrorsOnOpen runs once per interaction, including under StrictMode's effect rehearsal.
    claimReveal() {
      const isFirst = !isRevealClaimed;
      isRevealClaimed = true;
      return isFirst;
    },
  };
}
type OverlayOwner = ReturnType<typeof createOverlayOwner>;

// The shared shell of TenonDialogForm and TenonDrawerForm. It owns submission, closing, discard,
// Reset, modes, the pending lock, the inline fallback and focus wrapping; open state, the ending and
// retirement belong to the interaction that opened it.
export function TenonOverlayForm<Model, Kind extends TenonOverlayKind>(
  props: TenonOverlayFormProps<Model, Kind> & { kind: Kind },
): ReactElement {
  const {
    kind,
    form,
    readOnly = false,
    disabled = false,
    title,
    description,
    formConfig,
    submitLabel,
    cancelLabel,
    showReset = false,
    resetLabel,
    submitDisabled = false,
    submitTone,
    unconfirmedFeedback,
    resultContent,
    discardTitle,
    discardDescription,
    renderActions,
    revealErrorsOnOpen = false,
    initialFocus,
    finalFocus,
    className,
    children,
  } = props;
  const presentation = PRESENTATION[kind];
  const interaction = useTenonOverlayInteraction();
  const registration = findOverlayForm(form);
  if (registration?.kind !== kind) {
    throw new Error(`${presentation.container} requires a form from ${presentation.hook}`);
  }
  if (!registration.hasSubmit && !readOnly) {
    throw new Error(`${presentation.container} without onSubmit requires readOnly`);
  }
  const { outcomes } = registration;
  const { t } = useTranslation(["common"]);
  // The overlay joins the page's protection where the page has one; elsewhere its own close guard
  // is the only one.
  const hasPageGuard = useContext(PageGuardContext) !== undefined;
  const [owner] = useState(createOverlayOwner);
  owner.assertForm(form.store);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<{ error: unknown }>();
  const [messageFocus, setMessageFocus] = useState(0);
  const [isDiscardOpen, setIsDiscardOpen] = useState(false);
  const keepEditing = useRef<HTMLButtonElement>(null);
  const result = useRef<HTMLDivElement>(null);
  const formId = useId();
  // Nullish or false means absent, so a wrapper can pass `issued && <Slip />`.
  const hasResult =
    resultContent !== undefined && resultContent !== null && resultContent !== false;
  // Retirement precedes the popup's focus return: on unmount React runs this ancestor's layout
  // cleanup before the focus manager computes its return element, so finalFocus sees it.
  useLayoutEffect(() => {
    owner.mount();
    return () => {
      owner.retire();
      owner.answerDiscard(false);
    };
  }, [owner]);
  // Credentials leave the native store in the commit that shows the result.
  useLayoutEffect(() => {
    if (hasResult) {
      form.reset();
    }
  }, [form, hasResult]);
  // Unmounting the form drops any focus it held. A child's own mount effect has already run, so a
  // control it focused keeps focus.
  useEffect(() => {
    const element = result.current;
    if (
      element &&
      (document.activeElement === document.body ||
        !element.closest("[role=dialog]")?.contains(document.activeElement))
    ) {
      element.focus({ preventScroll: true });
    }
  }, [hasResult]);

  function showFailure(error: unknown) {
    setFailure({ error });
    setMessageFocus((count) => count + 1);
  }
  // Owned button, Enter and submitAction share this entry. Refusals settle normally and clear
  // nothing; the lock is taken synchronously, before native submission starts.
  async function submit() {
    const scope = owner.getScope();
    if (
      !scope ||
      !owner.canEdit() ||
      owner.getDiscard() ||
      readOnly ||
      disabled ||
      submitDisabled
    ) {
      return;
    }
    owner.start();
    setPending(true);
    setFailure(undefined);
    outcomes.clear();
    let isCompleted = false;
    try {
      const { submissionAttempt, isFailed } = await scope.submitWithStatus();
      if (!owner.isMounted()) {
        return;
      }
      // A draft stop starts no attempt; a validation stop or a retired attempt records nothing.
      const outcome =
        submissionAttempt === undefined ? undefined : outcomes.take(submissionAttempt);
      if (outcome === "completed") {
        isCompleted = true;
      } else if (isFailed) {
        // The capture-phase submit bypassed the Form's own focus. An unconfirmed write may already
        // be saved, so its warning takes focus ahead of any field.
        if (scope.serverFeedback.get().formErrors.some(isUnconfirmedWrite)) {
          setMessageFocus((count) => count + 1);
        } else {
          scope.focusErrors();
        }
      }
    } catch (error) {
      // An exception escaped the wrapped onSubmit, such as a throwing validator.
      if (owner.isMounted()) {
        showFailure(error);
      }
    } finally {
      // A completing submission keeps its lock through the close.
      if (isCompleted) {
        owner.close();
        interaction.acceptClose("completed");
      } else if (owner.isMounted()) {
        owner.settle();
        setPending(false);
      }
    }
  }
  // Semantic Reset restores the opening values with view cleanup, even at equal values.
  function reset() {
    const scope = owner.getScope();
    if (!scope || !owner.canEdit() || owner.getDiscard() || readOnly || disabled) {
      return false;
    }
    setFailure(undefined);
    scope.reset();
    return true;
  }
  function accept() {
    owner.close();
    interaction.acceptClose("dismissed");
  }
  // Cancel, the close button, Escape, the backdrop and requestClose share this entry; concurrent
  // requests share one discard decision.
  function requestClose(): Promise<boolean> {
    if (!owner.isMounted()) {
      return Promise.resolve(false);
    }
    if (owner.isClosing()) {
      return Promise.resolve(true);
    }
    const decision = owner.getDiscard();
    if (decision) {
      return decision;
    }
    if (owner.isPending()) {
      return Promise.resolve(false);
    }
    // A result step has nothing left to discard.
    const hasChanges =
      !hasResult &&
      ((form.state.isDirty && !form.state.isDefaultValue) ||
        (owner.getScope()?.hasAnyDraft() ?? false));
    if (!hasChanges) {
      accept();
      return Promise.resolve(true);
    }
    setIsDiscardOpen(true);
    const next = owner.askDiscard().then((isDiscarded) => {
      owner.setDiscard(undefined);
      // A discard yields to retirement that happened while the prompt was open.
      if (!isDiscarded || !owner.isMounted() || owner.isPending()) {
        return false;
      }
      accept();
      return true;
    });
    owner.setDiscard(next);
    return next;
  }
  function answer(isDiscarded: boolean) {
    setIsDiscardOpen(false);
    owner.answerDiscard(isDiscarded);
  }
  // Base UI treats a function's null as its default and then moves focus even when focus is
  // elsewhere, so a retired interaction returns false.
  const guardedFinalFocus: DialogPrimitive.Popup.Props["finalFocus"] = (closeType) => {
    if (!owner.isMounted() || interaction.isRetired()) {
      return false;
    }
    if (typeof finalFocus === "function") {
      return finalFocus(closeType);
    }
    if (typeof finalFocus === "boolean") {
      return finalFocus;
    }
    return finalFocus?.current ?? true;
  };

  const editingCancelKey = readOnly ? "actions.close" : "actions.cancel";
  const cancelAction = (
    <Button
      type="button"
      variant="outline"
      className={ACTION}
      disabled={pending}
      onClick={() => {
        void requestClose();
      }}
    >
      {cancelLabel ?? t(hasResult ? "actions.done" : editingCancelKey)}
    </Button>
  );
  // The busy indicator covers the kept, transparent label, so the primary keeps its width, focus
  // and accessible name.
  const submitAction = readOnly ? null : (
    <Button
      type="submit"
      form={formId}
      variant={submitTone}
      className={cn(
        ACTION,
        "relative aria-busy:cursor-progress aria-busy:opacity-80 data-disabled:not-aria-busy:opacity-50",
      )}
      disabled={pending || disabled || submitDisabled}
      focusableWhenDisabled
      aria-busy={pending}
    >
      <span className={cn(pending && "opacity-0")}>{submitLabel ?? t("actions.save")}</span>
      {pending && (
        <span aria-hidden="true" className="absolute inset-0 grid place-items-center">
          <RiLoader4Line className="animate-spin motion-reduce:animate-none" />
        </span>
      )}
    </Button>
  );
  const resetAction = readOnly ? null : (
    <Button
      type="button"
      variant="outline"
      className={cn(ACTION, "sm:mr-auto")}
      disabled={pending || disabled}
      onClick={() => {
        reset();
      }}
    >
      {resetLabel ?? t("form.overlay.reset")}
    </Button>
  );
  const actions: TenonOverlayFormActions<Model> = {
    cancel: cancelAction,
    submit: submitAction,
    reset: resetAction,
    submitAction: submit,
    resetAction: reset,
    requestClose,
    pending,
    form,
  };
  const { Header, Title, Description, Footer } = presentation;
  // A result step leaves only the action that closes it.
  let footerActions: ReactNode = cancelAction;
  if (!hasResult) {
    footerActions = renderActions ? (
      renderActions(actions)
    ) : (
      <>
        {showReset && resetAction}
        {cancelAction}
        {submitAction}
      </>
    );
  }
  const content = (
    <>
      <Header className={presentation.header}>
        <Title className={presentation.title}>{title}</Title>
        {description && <Description>{description}</Description>}
      </Header>
      <div data-slot={presentation.bodySlot} className={presentation.body}>
        {hasResult ? (
          <div
            ref={result}
            data-slot="overlay-form-result"
            tabIndex={-1}
            className="grid gap-5 outline-none"
          >
            {resultContent}
          </div>
        ) : (
          // The overlay presents an unconfirmed write as its own warning, not a summary error. Its
          // forms always ask before a departure discards them, rather than staying with a page tab.
          <TenonFormPresentedFailureContext.Provider value={isUnconfirmedWrite}>
            <TenonFormRetentionContext value={false}>
              <TenonForm
                form={form}
                {...formConfig}
                readOnly={readOnly}
                disabled={disabled}
                warnWhenUnsavedChanges={hasPageGuard ? OVERLAY_UNSAVED_CHANGES : undefined}
                id={formId}
                onSubmitCapture={(event) => {
                  runOwnedFormEvent(event, undefined, () => {
                    void submit();
                  });
                }}
                onResetCapture={(event) => {
                  runOwnedFormEvent(event, undefined, () => {
                    reset();
                  });
                }}
              >
                <OverlayFormBody
                  form={form}
                  owner={owner}
                  pending={pending}
                  failure={failure}
                  messageFocus={messageFocus}
                  unconfirmedCopy={t(presentation.unconfirmed)}
                  unconfirmedFeedback={unconfirmedFeedback}
                  revealErrorsOnOpen={revealErrorsOnOpen}
                  onEscaped={showFailure}
                >
                  {children}
                </OverlayFormBody>
              </TenonForm>
            </TenonFormRetentionContext>
          </TenonFormPresentedFailureContext.Provider>
        )}
      </div>
      <Footer className={presentation.footer}>{footerActions}</Footer>
      {/* Last in the popup, so the primitive's default initial focus reaches the fields first. */}
      <Button
        type="button"
        variant="ghost"
        size={presentation.closeSize}
        className={presentation.close}
        disabled={pending}
        aria-label={t("actions.close")}
        onClick={() => {
          void requestClose();
        }}
      >
        <RiCloseLine aria-hidden="true" className={presentation.closeIcon} />
      </Button>
    </>
  );
  const Root = kind === "dialog" ? Dialog : Sheet;
  return (
    <Root
      open={interaction.open}
      // Every dismissal goes through the guarded close; an accepted close changes open itself.
      onOpenChange={(open, details) => {
        if (!open) {
          details.cancel();
          void requestClose();
        }
      }}
      onOpenChangeComplete={(open) => {
        if (!open) {
          interaction.exitComplete();
        }
      }}
    >
      {kind === "dialog" ? (
        <DialogContent
          showCloseButton={false}
          initialFocus={initialFocus}
          finalFocus={guardedFinalFocus}
          className={cn(presentation.popup, className)}
        >
          {content}
        </DialogContent>
      ) : (
        <SheetContent
          side="right"
          showCloseButton={false}
          initialFocus={initialFocus}
          finalFocus={guardedFinalFocus}
          className={cn(presentation.popup, className)}
        >
          {content}
        </SheetContent>
      )}
      <AlertDialog
        open={isDiscardOpen}
        onOpenChange={(open) => {
          if (!open) {
            answer(false);
          }
        }}
      >
        {/* Nested in the overlay, the prompt draws its own backdrop over it. */}
        <AlertDialogContent initialFocus={keepEditing} forceBackdrop>
          <AlertDialogHeader>
            <AlertDialogTitle>{discardTitle ?? t("discard.title")}</AlertDialogTitle>
            <AlertDialogDescription>
              {discardDescription ?? t("discard.description")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            {/* Keep editing closes through the primitive, which returns focus where it was. */}
            <AlertDialogCancel ref={keepEditing} className="pointer-coarse:h-11">
              {t("actions.keepEditing")}
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              className="pointer-coarse:h-11"
              onClick={() => answer(true)}
            >
              {t("actions.discard")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Root>
  );
}

// Inside the Form: connects the workflow to the Form scope, renders the inline messages and holds
// the fields under the pending lock.
function OverlayFormBody<Model>({
  form,
  owner,
  pending,
  failure,
  messageFocus,
  unconfirmedCopy,
  unconfirmedFeedback,
  revealErrorsOnOpen,
  onEscaped,
  children,
}: {
  form: TenonOverlayShellForm<Model>;
  owner: OverlayOwner;
  pending: boolean;
  failure: { error: unknown } | undefined;
  messageFocus: number;
  unconfirmedCopy: string;
  unconfirmedFeedback: TenonOverlayFormProps<Model, TenonOverlayKind>["unconfirmedFeedback"];
  revealErrorsOnOpen: boolean;
  onEscaped: (error: unknown) => void;
  children: ReactNode;
}) {
  const scope = useTenonFormScope(form.store);
  const { t } = useTranslation(["common"]);
  const message = useRef<HTMLDivElement>(null);
  const fields = useRef<HTMLDivElement>(null);
  const unconfirmedFailure = useSelector(scope.serverFeedback, (state) =>
    state.formErrors.find(isUnconfirmedWrite),
  );
  const isUnconfirmed = unconfirmedFailure !== undefined;
  const fallback = failure ? getErrorMessage(failure.error, t) : undefined;
  const hasMessage = isUnconfirmed || Boolean(fallback);
  useLayoutEffect(() => owner.attach(scope), [owner, scope]);
  useEffect(() => {
    // Only a shown message takes focus, on its own box; a failure without copy, such as a
    // cancellation, has none.
    const shown = message.current?.querySelector("p");
    if (messageFocus > 0 && shown) {
      shown.focus({ preventScroll: true, focusVisible: true });
      shown.scrollIntoView?.({ block: "nearest" });
    }
  }, [messageFocus]);
  // Existing errors appear as a step check reveals them: fields touched, hidden ones listed and the
  // first one focused. It runs after the fields mount and never counts as a submission.
  useEffect(() => {
    if (!revealErrorsOnOpen || !owner.claimReveal()) {
      return;
    }
    void (async () => {
      try {
        await form.validateAllFields("submit");
        await form.validate("submit");
      } catch (error) {
        if (owner.isMounted()) {
          onEscaped(error);
        }
        return;
      }
      if (owner.isMounted() && !form.state.isValid) {
        scope.revealErrors(Object.keys(form.fieldInfo));
      }
    })();
  }, [form, onEscaped, owner, revealErrorsOnOpen, scope]);
  // Text input reaches native fields without a keydown, such as from a context menu.
  useEffect(() => {
    const element = fields.current;
    function block(event: Event) {
      if (!owner.canEdit() && event.target instanceof Node && element?.contains(event.target)) {
        event.preventDefault();
        if (event.type === "touchstart") {
          event.stopPropagation();
        }
      }
    }
    element?.addEventListener("beforeinput", block, true);
    element?.addEventListener("touchstart", block, { capture: true, passive: false });
    return () => {
      element?.removeEventListener("beforeinput", block, true);
      element?.removeEventListener("touchstart", block, true);
    };
  }, [owner]);
  // The lock closes form-owned popups and rejects late events like a Steps lock, but keeps controls
  // enabled, so values stay readable and focus stays where it was.
  const lock = useMemo(
    () => ({
      isActive: true,
      isLocked: pending,
      disablesWhenLocked: false,
      canInteract: owner.canEdit,
      ownsField: () => true,
    }),
    [owner, pending],
  );
  // While locked, edits whose DOM target sits in the fields stop here. Tab still moves focus and
  // Escape still reaches the overlay's guarded close. A portal among the children keeps its events,
  // such as a confirmation awaited inside onSubmit; form-owned popups close under the lock and
  // reject late events themselves.
  function blockEdit(event: SyntheticEvent) {
    if (
      !owner.canEdit() &&
      event.target instanceof Node &&
      fields.current?.contains(event.target)
    ) {
      event.preventDefault();
      event.stopPropagation();
    }
  }
  return (
    <>
      {/* Rendered only with content, so an empty message adds no space above the fields. */}
      {hasMessage && (
        <div ref={message} data-slot="overlay-form-message">
          {/* A possible write is a warning, not an error. Save stays available unless the wrapper
              locks it. Only a wrapper's own feedback passes the failure, which FormMessage needs
              before it shows a recovery action. */}
          {isUnconfirmed && (
            <FormMessage
              tone="warning"
              tabIndex={-1}
              className={MESSAGE}
              error={unconfirmedFeedback && unconfirmedFailure}
              message={unconfirmedFeedback?.message ?? unconfirmedCopy}
              recovery={unconfirmedFeedback?.recovery ?? false}
            />
          )}
          {fallback ? (
            <FormMessage
              tone="error"
              tabIndex={-1}
              className={MESSAGE}
              error={failure?.error}
              message={fallback}
              recovery={<></>}
            />
          ) : null}
        </div>
      )}
      <TenonFormStepContext.Provider value={lock}>
        <div
          ref={fields}
          data-slot="overlay-form-fields"
          data-locked={pending || undefined}
          // Controls and labels set their own cursors, so the busy cursor reaches each of them.
          className="grid gap-5 data-locked:cursor-progress data-locked:**:cursor-progress"
          onKeyDownCapture={(event) => {
            if (event.key !== "Tab" && event.key !== "Escape") {
              blockEdit(event);
            }
          }}
          onPointerDownCapture={blockEdit}
          onMouseDownCapture={blockEdit}
          onClickCapture={blockEdit}
          onPasteCapture={blockEdit}
          onCutCapture={blockEdit}
          onDropCapture={blockEdit}
        >
          {children}
        </div>
      </TenonFormStepContext.Provider>
    </>
  );
}
