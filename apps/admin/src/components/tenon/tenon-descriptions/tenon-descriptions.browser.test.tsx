import type { ReactNode } from "react";
import { I18nextProvider } from "react-i18next";
import { expect, it } from "vite-plus/test";
import { page } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import { createI18n } from "#/lib/factories/i18n.factory.ts";

import { TenonDescriptions } from "./tenon-descriptions.tsx";

const CONTACT = {
  name: "Lin Mei",
  notes: "Prefers email",
  role: "Auditor",
  region: "North",
  team: "Operations",
};

async function mount(content: ReactNode) {
  // Wide enough for one 20rem cell, so the block keeps labels beside values unless told otherwise.
  return render(
    <I18nextProvider i18n={createI18n()}>
      <div style={{ width: "24rem" }}>{content}</div>
    </I18nextProvider>,
  );
}

function box(text: string) {
  return page.getByText(text, { exact: true }).element().getBoundingClientRect();
}

// Where a value sits relative to its label.
function arrangement(label: string, value: string) {
  const term = box(label);
  const definition = box(value);
  if (definition.left >= term.right && definition.top < term.bottom) {
    return "beside";
  }
  if (definition.top >= term.bottom && Math.abs(definition.left - term.left) < 1) {
    return "below";
  }
  return `at ${definition.left},${definition.top} from ${term.left},${term.top}`;
}

// How a label sits in its box: on one line cut off at the box's edge, or wrapped within it.
function fit(text: string) {
  const element = page.getByText(text, { exact: true }).element();
  const lineHeight = Number.parseFloat(getComputedStyle(element).lineHeight);
  const lines = Math.round(element.getBoundingClientRect().height / lineHeight);
  if (lines === 1 && element.scrollWidth > element.clientWidth) {
    return "one clipped line";
  }
  if (lines > 1 && element.scrollWidth <= element.clientWidth) {
    return "wrapped";
  }
  return `${lines} lines, ${element.scrollWidth}px of content in ${element.clientWidth}px`;
}

it("puts a horizontal item's value beside its label and a vertical item's value under it", async () => {
  await mount(
    <>
      <TenonDescriptions
        data={CONTACT}
        items={[
          { key: "name", label: "Name" },
          { key: "notes", label: "Notes", layout: "vertical" },
        ]}
      />
      <TenonDescriptions
        data={CONTACT}
        layout="vertical"
        items={[{ key: "role", label: "Role" }]}
      />
    </>,
  );
  expect(arrangement("Name", "Lin Mei")).toBe("beside");
  expect(arrangement("Notes", "Prefers email")).toBe("below");
  expect(arrangement("Role", "Auditor")).toBe("below");
});

it("keeps a one-line block's horizontal labels on one line, cut at their box, and wraps every other label", async () => {
  const oneLine = "Primary contact for escalations outside business hours and on public holidays";
  const vertical =
    "Secondary contact for escalations outside business hours and on public holidays";
  const fixedTrack = "Regional contact for escalations";
  const wrapping = "Team contact for escalations outside business hours and on public holidays";
  await mount(
    <>
      <TenonDescriptions
        data={CONTACT}
        labelWrap={false}
        items={[
          { key: "name", label: oneLine },
          { key: "notes", label: vertical, layout: "vertical" },
        ]}
      />
      {/* A fixed label width takes precedence over labelWrap: labels wrap in its track. */}
      <TenonDescriptions
        data={CONTACT}
        labelWrap={false}
        labelWidth="6rem"
        items={[{ key: "region", label: fixedTrack }]}
      />
      <TenonDescriptions data={CONTACT} items={[{ key: "team", label: wrapping }]} />
    </>,
  );
  expect(fit(oneLine)).toBe("one clipped line");
  expect(fit(vertical)).toBe("wrapped");
  expect(fit(fixedTrack)).toBe("wrapped");
  expect(fit(wrapping)).toBe("wrapped");
});
