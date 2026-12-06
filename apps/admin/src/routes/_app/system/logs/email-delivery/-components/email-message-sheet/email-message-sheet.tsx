import { RiCloseLine } from "@remixicon/react";
import { Link } from "@tanstack/react-router";
import { useCallback, useRef } from "react";
import { useTranslation } from "react-i18next";

import { TenonDescriptions } from "#/components/tenon/tenon-descriptions/tenon-descriptions.tsx";
import type { TenonDescriptionsItem } from "#/components/tenon/tenon-descriptions/tenon-descriptions.tsx";
import { TenonTimeline } from "#/components/tenon/tenon-timeline/tenon-timeline.tsx";
import { TenonValue } from "#/components/tenon/tenon-value/tenon-value.tsx";
import { Button } from "#/components/ui/button.tsx";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "#/components/ui/sheet.tsx";
import { DeletedMarker } from "#/routes/_app/system/-components/deleted-marker/deleted-marker.tsx";
import {
  EMAIL_LOCALE_LABELS,
  EMAIL_TEMPLATE_OPTIONS,
} from "#/routes/_app/system/-constants/email-options.constants.ts";
import {
  EMAIL_FAILURE_KIND_OPTIONS,
  EMAIL_MESSAGE_STATUS_OPTIONS,
  EMAIL_SEND_STATUS_OPTIONS,
} from "#/routes/_app/system/logs/email-delivery/-constants/email-message-options.constants.ts";
import type { EmailMessage } from "@tenon/contracts";

import { TechnicalDetails } from "./components/technical-details/technical-details.tsx";

type EmailMessageSheetProps = {
  message: EmailMessage;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  finalFocus: () => HTMLElement | null;
};

// A send and its delivery events can be seconds apart, so every time reads to the second.
const TIME = { type: "dateTime", format: { second: "2-digit" } } as const;

// A read-only delivery log entry: its status first, then who received which template, what the sender
// recorded, the provider's delivery events and the collapsed identifiers. The record arrives with
// its list row, so opening it sends no request.
export function EmailMessageSheet({
  message,
  open,
  onOpenChange,
  finalFocus,
}: EmailMessageSheetProps) {
  const { t } = useTranslation(["email", "common"]);
  const closeRef = useRef<HTMLButtonElement>(null);
  // Enter the modal on Close before Base UI hides the focused recipient button. Base UI skips
  // `initialFocus` once focus is inside, and Close's ref attaches before the panel's, so this places it.
  const enterOnClose = useCallback((element: HTMLDivElement | null) => {
    if (element) {
      closeRef.current?.focus({ preventScroll: true });
    }
  }, []);
  const basicItems: TenonDescriptionsItem<EmailMessage>[] = [
    { key: "recipient", label: t("fields.recipient") },
    {
      key: "userId",
      label: t("fields.user"),
      render: ({ userName, isUserDeleted }) => (
        <span className="flex flex-wrap items-center gap-1.5">
          {userName}
          {isUserDeleted && <DeletedMarker />}
        </span>
      ),
    },
    {
      key: "templateKey",
      label: t("fields.template"),
      valueType: { type: "enum", options: EMAIL_TEMPLATE_OPTIONS },
    },
    {
      key: "templateContentHash",
      label: t("sheet.version"),
      mono: true,
      // The template's page shows this version's stored content.
      render: ({ templateKey, templateContentHash }) => (
        <Link
          to="/system/email-templates/$templateKey"
          params={{ templateKey }}
          search={{ version: templateContentHash }}
          className="inline-flex items-center font-medium text-tn-brand-solid underline-offset-4 hover:underline pointer-coarse:min-h-11"
        >
          {templateContentHash.slice(0, 8)}
        </Link>
      ),
    },
    {
      key: "locale",
      label: t("fields.locale"),
      render: ({ locale }) => t(EMAIL_LOCALE_LABELS[locale]),
    },
    { key: "createdAt", label: t("sheet.submittedAt"), valueType: TIME },
    { key: "finishedAt", label: t("sheet.finishedAt"), valueType: TIME },
  ];
  const resultItems: TenonDescriptionsItem<EmailMessage>[] = [
    {
      key: "sendStatus",
      label: t("sheet.sendStatus"),
      valueType: { type: "enum", options: EMAIL_SEND_STATUS_OPTIONS },
    },
    {
      key: "failureKind",
      label: t("sheet.failureKind"),
      valueType: { type: "enum", options: EMAIL_FAILURE_KIND_OPTIONS },
    },
    { key: "failureCode", label: t("sheet.failureCode"), mono: true },
    { key: "attempts", label: t("sheet.attempts"), valueType: "number" },
  ];
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        render={<div ref={enterOnClose} tabIndex={-1} />}
        showCloseButton={false}
        initialFocus={closeRef}
        finalFocus={finalFocus}
        className="detail-sheet"
      >
        <div className="flex h-14 shrink-0 items-center justify-between gap-2 border-b px-5 pr-2.5">
          <SheetTitle className="truncate font-semibold">{message.recipient}</SheetTitle>
          <SheetClose
            render={
              <Button
                ref={closeRef}
                type="button"
                variant="ghost"
                size="icon"
                className="size-10 shrink-0"
                aria-label={t("sheet.close")}
              />
            }
          >
            <RiCloseLine aria-hidden="true" className="size-4.5" />
          </SheetClose>
        </div>
        <div className="flex min-h-0 flex-1 flex-col gap-7 overflow-y-auto p-5">
          <SheetDescription
            render={<div />}
            className="flex flex-wrap items-center gap-2.5 text-foreground"
          >
            <TenonValue
              value={message.status}
              valueType={{ type: "enum", options: EMAIL_MESSAGE_STATUS_OPTIONS }}
            />
            <TenonValue value={message.createdAt} valueType={TIME} />
          </SheetDescription>
          <section className="grid gap-2">
            <h3 className="text-xs font-medium text-muted-foreground">
              {t("sheet.basicInformation")}
            </h3>
            <TenonDescriptions data={message} items={basicItems} labelWidth="10rem" />
          </section>
          <section className="grid gap-2">
            <h3 className="text-xs font-medium text-muted-foreground">{t("sheet.sendResult")}</h3>
            <TenonDescriptions data={message} items={resultItems} labelWidth="10rem" />
          </section>
          <section className="grid gap-2">
            <h3 className="text-xs font-medium text-muted-foreground">{t("sheet.events")}</h3>
            {message.events.length ? (
              <TenonTimeline
                items={message.events.map((event, index) => {
                  // An event's type is one of the statuses, so it takes that status's label and tone.
                  const option = EMAIL_MESSAGE_STATUS_OPTIONS[event.type];
                  const kind = [event.reasonType, event.reasonSubType]
                    .filter((part) => part !== null)
                    .join(" / ");
                  return {
                    // Events have no identifier of their own; the list is fixed once the row arrives.
                    key: String(index),
                    title: t(option.label),
                    tone: option.tone,
                    content: (
                      <>
                        <TenonValue value={event.occurredAt} valueType={TIME} />
                        {kind && <div>{kind}</div>}
                        {event.reason !== null && <div>{event.reason}</div>}
                      </>
                    ),
                  };
                })}
              />
            ) : (
              <p className="text-muted-foreground">{t("sheet.noEvents")}</p>
            )}
          </section>
          <TechnicalDetails message={message} />
        </div>
      </SheetContent>
    </Sheet>
  );
}
