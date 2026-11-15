import { RiShieldLine, RiSignpostLine } from "@remixicon/react";
import type { RemixiconComponentType } from "@remixicon/react";
import { cn } from "cn";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "#/components/ui/empty.tsx";
import { STATUS_ICONS } from "#/lib/constants/status-icon.constants.ts";

// Each outcome's icon, its tone and its default title; access and not-found reuse the titles their
// pages already show.
const RESULT_PRESETS = {
  success: { icon: STATUS_ICONS.success.line, tone: "success", title: "common:result.success" },
  error: { icon: STATUS_ICONS.error.line, tone: "error", title: "common:result.error" },
  info: { icon: STATUS_ICONS.info.line, tone: "info", title: "common:result.info" },
  warning: { icon: STATUS_ICONS.warning.line, tone: "warning", title: "common:result.warning" },
  "403": { icon: RiShieldLine, tone: "neutral", title: "common:access.title" },
  "404": { icon: RiSignpostLine, tone: "neutral", title: "common:navigation.notFound" },
} as const;

type TenonResultProps = {
  status: keyof typeof RESULT_PRESETS;
  // Replaces the preset's icon; the status keeps its tone.
  icon?: RemixiconComponentType;
  title?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  // A full page's outcome is its h1, which navigation focuses; a result inside a page uses a lower level.
  headingLevel?: 1 | 2 | 3;
  className?: string;
};

// An operation or page outcome on shadcn Empty: a raised icon square in the status's tone,
// a title, an optional description (such as an error reference) and centred actions.
export function TenonResult({
  status,
  icon,
  title,
  description,
  actions,
  headingLevel = 1,
  className,
}: TenonResultProps) {
  const { t } = useTranslation(["common"]);
  const preset = RESULT_PRESETS[status];
  const Icon = icon ?? preset.icon;
  const Heading = `h${headingLevel}` as const;
  const heading = title ?? t(preset.title);
  return (
    <Empty
      data-status={status}
      data-tone={preset.tone}
      className={cn("px-4 pt-12 pb-6", className)}
    >
      <EmptyHeader>
        <EmptyMedia
          variant="icon"
          className={cn(
            "size-12 rounded-xl bg-tn-panel shadow-tn-float",
            // A role's icon takes its contrast-checked text colour; 403 and 404 stay Quiet Grey.
            preset.tone === "neutral" ? "text-tn-tone-icon" : "text-tn-tone-fg",
          )}
        >
          <Icon aria-hidden="true" className="size-5" />
        </EmptyMedia>
        <EmptyTitle
          className={cn(
            "text-xl font-semibold",
            // Han text keeps neutral tracking, even under an English interface.
            typeof heading === "string" && /\p{Script=Han}/u.test(heading) && "tracking-normal",
          )}
        >
          <Heading tabIndex={headingLevel === 1 ? -1 : undefined} className="outline-none">
            {heading}
          </Heading>
        </EmptyTitle>
        {description !== undefined && <EmptyDescription>{description}</EmptyDescription>}
      </EmptyHeader>
      {actions !== undefined && (
        <EmptyContent className="flex-row flex-wrap justify-center gap-2">{actions}</EmptyContent>
      )}
    </Empty>
  );
}
