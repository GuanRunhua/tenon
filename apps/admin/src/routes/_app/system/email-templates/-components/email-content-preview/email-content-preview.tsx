import { useId, useState } from "react";
import { useTranslation } from "react-i18next";

import { ReadErrorAlert } from "#/components/errors/read-error-alert/read-error-alert.tsx";
import { TenonAlert } from "#/components/tenon/tenon-alert/tenon-alert.tsx";
import { Skeleton } from "#/components/ui/skeleton.tsx";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "#/components/ui/tabs.tsx";
import { usePausedReadMessage } from "#/hooks/use-paused-read-message.ts";
import { useGetEmailTemplatePreview } from "#/lib/apis/email/get-email-template-preview.api.ts";
import { getErrorMessage } from "#/lib/utils/error-message.util.ts";
import { EMAIL_LOCALE_LABELS } from "#/routes/_app/system/-constants/email-options.constants.ts";
import { localeSchema } from "@tenon/contracts";
import type { EmailTemplateKey } from "@tenon/contracts";

type EmailContentPreviewProps = {
  templateKey: EmailTemplateKey;
  contentHash: string;
  currentContentHash: string | null;
};

// One version's subject and body in the chosen language, as the rendered email or its plain text.
// The rendered email runs no script and takes no pointer or keyboard input, so its links stay
// inert; its frame takes the email's height. A read waiting for the network says so in place of
// its loading or obsolete error, above any content already shown.
export function EmailContentPreview({
  templateKey,
  contentHash,
  currentContentHash,
}: EmailContentPreviewProps) {
  const { t, i18n } = useTranslation(["email", "common"]);
  const headingId = useId();
  const [locale, setLocale] = useState(() => localeSchema.parse(i18n.language));
  const [format, setFormat] = useState("preview");
  const content = useGetEmailTemplatePreview({ templateKey, contentHash, locale });
  const pausedMessage = usePausedReadMessage(content.isPaused);
  const isOlder = currentContentHash !== null && contentHash !== currentContentHash;
  return (
    <section aria-labelledby={headingId} className="min-w-0 rounded-xl border bg-card p-5 sm:p-6">
      <h2 id={headingId} className="mb-3 text-base font-semibold">
        {t("templatePages.detail.content")}
      </h2>
      <Tabs value={format} onValueChange={setFormat} className="gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <p className="mr-auto min-w-0 wrap-break-word">
            <span className="mr-1.5 text-muted-foreground">
              {t("templatePages.detail.subject")}
            </span>
            <span className="font-medium">{content.data?.subject}</span>
          </p>
          <Tabs value={locale} onValueChange={(value) => setLocale(localeSchema.parse(value))}>
            <TabsList aria-label={t("templatePages.detail.language")}>
              {localeSchema.options.map((option) => (
                <TabsTrigger key={option} value={option}>
                  {t(EMAIL_LOCALE_LABELS[option])}
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
          <TabsList aria-label={t("templatePages.detail.format")}>
            <TabsTrigger value="preview">{t("templatePages.detail.preview")}</TabsTrigger>
            <TabsTrigger value="text">{t("templatePages.detail.plainText")}</TabsTrigger>
          </TabsList>
        </div>
        {isOlder && (
          <TenonAlert
            status="warning"
            title={t("templatePages.detail.olderVersion", {
              hash: contentHash.slice(0, 8),
              current: currentContentHash.slice(0, 8),
            })}
          />
        )}
        <TenonAlert status="info" title={t("templatePages.detail.sampleValues")} />
        {content.error && !content.data && !pausedMessage && (
          <ReadErrorAlert
            error={content.error}
            message={getErrorMessage(content.error, t)}
            disabled={content.isFetching}
            onRetry={() => void content.refetch()}
          />
        )}
        {pausedMessage && (
          <p role="status" className="text-sm text-muted-foreground">
            {pausedMessage}
          </p>
        )}
        {content.isPending && !pausedMessage && <Skeleton className="h-96 w-full" />}
        {content.data && (
          <div className="overflow-hidden rounded-lg border has-focus-visible:border-ring has-focus-visible:ring-[3px] has-focus-visible:ring-ring/50">
            <TabsContent value="preview">
              <iframe
                title={t("templatePages.detail.previewTitle")}
                inert
                sandbox="allow-same-origin"
                srcDoc={content.data.html}
                ref={refitOnWidthChange}
                onLoad={(event) => fitToContent(event.currentTarget)}
                className="block w-full border-0"
              />
            </TabsContent>
            <TabsContent value="text">
              <pre className="p-4 font-mono text-xs/5 wrap-break-word whitespace-pre-wrap">
                {content.data.text}
              </pre>
            </TabsContent>
          </div>
        )}
      </Tabs>
    </section>
  );
}

// Collapsing the frame first lets a shorter email shrink it, since the document's height never
// falls below the frame's own.
function fitToContent(frame: HTMLIFrameElement) {
  frame.style.height = "0px";
  frame.style.height = `${frame.contentDocument?.documentElement.scrollHeight ?? 0}px`;
}

// A narrower frame wraps the email onto more lines, so a width change refits the height. Height
// changes, including the fit's own, are ignored. The width is read on attach rather than from the
// first observation, which a background tab can deliver only after a resize. Returning to the
// Preview tab mounts a new frame and observer.
function refitOnWidthChange(frame: HTMLIFrameElement) {
  let width = frame.getBoundingClientRect().width;
  const observer = new ResizeObserver(([entry]) => {
    if (entry === undefined || entry.contentRect.width === width) {
      return;
    }
    width = entry.contentRect.width;
    fitToContent(frame);
  });
  observer.observe(frame);
  return () => observer.disconnect();
}
