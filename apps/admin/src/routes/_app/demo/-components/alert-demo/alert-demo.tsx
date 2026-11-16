import { RiMailSendLine } from "@remixicon/react";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { TenonAlert } from "#/components/tenon/tenon-alert/tenon-alert.tsx";
import { Button } from "#/components/ui/button.tsx";
import { DemoBlock } from "#/routes/_app/demo/-components/demo-block/demo-block.tsx";

// Synthetic notices exercise composition and caller-owned interaction without business writes.
export function AlertDemo() {
  const { t } = useTranslation(["demo"]);
  const [isVisible, setIsVisible] = useState(true);
  const [actionCount, setActionCount] = useState(0);
  const restore = useRef<HTMLButtonElement>(null);
  return (
    <div className="grid gap-5">
      <DemoBlock
        title={t("displayDemo.alert.statusesTitle")}
        description={t("displayDemo.alert.statusesDescription")}
      >
        <div className="grid gap-4 lg:grid-cols-2">
          {(["success", "info", "warning", "error"] as const).map((status) => (
            <TenonAlert
              key={status}
              status={status}
              title={t(`displayDemo.alert.presets.${status}.title`)}
              description={t(`displayDemo.alert.presets.${status}.description`)}
            />
          ))}
        </div>
      </DemoBlock>
      <DemoBlock
        title={t("displayDemo.alert.compositionTitle")}
        description={t("displayDemo.alert.compositionDescription")}
      >
        <div className="grid gap-4">
          <TenonAlert title={t("displayDemo.alert.mainOnly")} />
          <TenonAlert icon={false} status="success" title={t("displayDemo.alert.hiddenIcon")} />
          <TenonAlert bordered={false} title={t("displayDemo.alert.borderless")} />
          <TenonAlert
            icon={RiMailSendLine}
            title={t("displayDemo.alert.customTitle")}
            description={t("displayDemo.alert.customDescription")}
            actions={
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setActionCount((count) => count + 1)}
              >
                {t("displayDemo.alert.action")}
              </Button>
            }
          />
          <p className="text-sm text-muted-foreground">
            {t("displayDemo.alert.actionCount", { count: actionCount })}
          </p>
        </div>
      </DemoBlock>
      <DemoBlock
        title={t("displayDemo.alert.narrowTitle")}
        description={t("displayDemo.alert.narrowDescription")}
      >
        <div className="flex max-w-sm flex-col items-start gap-3">
          <Button
            ref={restore}
            type="button"
            variant="outline"
            className="justify-self-start"
            onClick={() => setIsVisible(true)}
          >
            {t("displayDemo.alert.restore")}
          </Button>
          {isVisible && (
            <TenonAlert
              status="warning"
              title={t("displayDemo.alert.dismissTitle")}
              description={
                <>
                  {t("displayDemo.alert.dismissDescription")}{" "}
                  <span>sample-reference-0123456789abcdefghijklmnopqrstuvwxyz</span>
                </>
              }
              actions={
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-auto min-h-7 max-w-full whitespace-normal"
                  onClick={() => setActionCount((count) => count + 1)}
                >
                  {t("displayDemo.alert.longAction")}
                </Button>
              }
              onClose={() => {
                setIsVisible(false);
                restore.current?.focus();
              }}
            />
          )}
        </div>
      </DemoBlock>
    </div>
  );
}
