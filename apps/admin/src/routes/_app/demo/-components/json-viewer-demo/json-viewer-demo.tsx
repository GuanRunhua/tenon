import { useState } from "react";
import { useTranslation } from "react-i18next";

import { TenonJsonViewer } from "#/components/tenon/tenon-json-viewer/tenon-json-viewer.tsx";
import { DemoBlock } from "#/routes/_app/demo/-components/demo-block/demo-block.tsx";
import { DemoSelect } from "#/routes/_app/demo/-components/demo-select/demo-select.tsx";

const DEPTHS = ["1", "2", "all"] as const;
const MAX_HEIGHTS = ["12rem", "20rem", "28rem"] as const;
const FORM_STATE = {
  values: {
    name: "Alex Chen",
    email: "alex@example.test",
    roles: ["editor", "auditor"],
    preferences: {
      locale: "zh-CN",
      density: "comfortable",
      notifications: { email: true, digest: "weekly" },
    },
  },
  meta: {
    name: { isDirty: true, isTouched: true, errors: [] },
    email: { isDirty: false, isTouched: true, errors: ["Email already in use"] },
  },
  isSubmitting: false,
  submissionAttempts: 2,
  canSubmit: false,
  serverFeedback: null,
};
// Each value beside the JSON it was written as.
const INLINE_VALUES: [string, unknown][] = [
  ['"Alex Chen"', "Alex Chen"],
  ["42", 42],
  ["true", true],
  ["null", null],
  ["{}", {}],
  ["[]", []],
  ['"…" (60)', "Disabled after five failed sign-ins from an unknown network."],
];
const REQUEST_LOG =
  "POST /api/rpc/user.disable 403 18ms\nrequest-id: 7f3c1e9a\nreason: role.admin cannot be disabled";

// A large readout with depth and height tools, the inline rule and plain text.
export function JsonViewerDemo() {
  const { t } = useTranslation(["demo"]);
  const [depth, setDepth] = useState<(typeof DEPTHS)[number]>("2");
  const [maxHeight, setMaxHeight] = useState<(typeof MAX_HEIGHTS)[number]>("20rem");
  return (
    <div className="grid gap-6">
      <DemoBlock
        title={t("insightsDemo.json.readoutTitle")}
        description={t("insightsDemo.json.readoutDescription")}
        settings={
          <>
            <DemoSelect
              label={t("insightsDemo.json.depth")}
              value={depth}
              items={DEPTHS.map((value) => ({
                value,
                label: value === "all" ? t("insightsDemo.json.allLevels") : value,
              }))}
              onChange={setDepth}
            />
            <DemoSelect
              label={t("insightsDemo.json.maxHeight")}
              value={maxHeight}
              items={MAX_HEIGHTS.map((value) => ({ value, label: value }))}
              onChange={setMaxHeight}
            />
          </>
        }
      >
        <TenonJsonViewer
          value={FORM_STATE}
          defaultExpandDepth={depth === "all" ? Number.POSITIVE_INFINITY : Number(depth)}
          maxHeight={maxHeight}
          inline="never"
          label={t("insightsDemo.json.formState")}
        />
      </DemoBlock>
      <DemoBlock
        title={t("insightsDemo.json.inlineTitle")}
        description={t("insightsDemo.json.inlineDescription")}
      >
        <dl className="grid grid-cols-[max-content_minmax(0,1fr)] items-start gap-x-6 gap-y-3 text-sm">
          {INLINE_VALUES.map(([source, value]) => (
            <div key={source} className="contents">
              <dt className="font-mono text-xs/6 text-muted-foreground">{source}</dt>
              <dd className="min-w-0">
                <TenonJsonViewer value={value} label={source} />
              </dd>
            </div>
          ))}
        </dl>
      </DemoBlock>
      <DemoBlock
        title={t("insightsDemo.json.textTitle")}
        description={t("insightsDemo.json.textDescription")}
      >
        <TenonJsonViewer text={REQUEST_LOG} label={t("insightsDemo.json.requestLog")} />
      </DemoBlock>
    </div>
  );
}
