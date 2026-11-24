import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, expect, it } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { Input } from "#/components/ui/input.tsx";
import { mountForm, resetHarness } from "#test/tenon-form.tsx";

import { useTenonForm } from "./hooks/use-tenon-form.ts";
import { TenonForm } from "./tenon-form.tsx";
import type { TenonFormUploadAttachment } from "./types/tenon-form-upload.types.ts";

type SizeModel = {
  custom: string;
  text: string;
  note: string;
  isAccepted: boolean;
  isEnabled: boolean;
  city: string | null;
  colours: string[];
  amount: number | null;
  time: string | null;
  budget: number;
  birthday: Date | null;
  period: { from: Date | null; to: Date | null };
  nickname: string;
  labels: string[];
  unit: string | null;
  plan: string | null;
  channels: string[];
  file: TenonFormUploadAttachment | null;
  region: string | null;
  lines: { name: string }[];
};
const attachment: TenonFormUploadAttachment = {
  id: "file-1",
  originalName: "brief.pdf",
  url: "https://files.example.test/brief.pdf",
};
const DEFAULTS: SizeModel = {
  custom: "",
  text: "",
  note: "",
  isAccepted: false,
  isEnabled: false,
  city: "syd",
  colours: ["red", "green"],
  amount: 5,
  time: null,
  budget: 3,
  birthday: null,
  period: { from: null, to: null },
  nickname: "",
  labels: ["urgent", "review"],
  unit: null,
  plan: null,
  channels: [],
  file: null,
  region: null,
  lines: [{ name: "" }],
};

function SizeHarness() {
  const form = useTenonForm({ defaultValues: DEFAULTS, onSubmit: () => undefined });
  return (
    <TenonForm form={form} size="xl">
      <form.Item name="custom" label="Custom">
        {({ field, controlProps }) => (
          <Input
            {...controlProps}
            value={field.state.value}
            onChange={(event) => field.handleChange(event.target.value)}
          />
        )}
      </form.Item>
      <form.Input name="text" label="Text" />
      <form.Textarea name="note" label="Note" />
      <form.Checkbox name="isAccepted" label="Accepted">
        I accept
      </form.Checkbox>
      <form.Switch name="isEnabled" label="Enabled" />
      <form.Select
        name="city"
        label="City"
        options={[{ value: "syd", label: "Sydney" }]}
        allowClear
      />
      <form.Select
        name="colours"
        label="Colours"
        multiple
        options={[
          { value: "red", label: "Red" },
          { value: "green", label: "Green" },
        ]}
      />
      <form.NumberInput name="amount" label="Amount" />
      <form.TimePicker name="time" label="Time" />
      <form.Slider name="budget" label="Budget" min={0} max={10} />
      <form.DatePicker name="birthday" label="Birthday" />
      <form.DateRangePicker name="period" label="Period" />
      <form.AutoComplete name="nickname" label="Nickname" items={["Sam"]} />
      <form.TagInput name="labels" label="Labels" />
      <form.TreeSelect name="unit" label="Unit" treeData={[{ key: "syd", title: "Sydney" }]} />
      <form.RadioGroup name="plan" label="Plan" options={[{ value: "free", label: "Free" }]} />
      <form.CheckboxGroup
        name="channels"
        label="Channels"
        options={[{ value: "email", label: "Email" }]}
      />
      <form.Upload name="file" label="File" upload={async () => attachment} />
      <form.Cascader name="region" label="Region" options={[{ value: "syd", label: "Sydney" }]} />
      <form.List name="lines" label="Lines">
        {({ rows }) =>
          rows.map((row) => {
            const name: `lines[${number}].name` = row.getFieldName("name");
            return <form.Input key={row.key} name={name} label="Line" />;
          })
        }
      </form.List>
      <form.Submit>Save</form.Submit>
    </TenonForm>
  );
}

beforeEach(async () => {
  resetHarness();
  await page.viewport(1280, 800);
});

// The element that draws each member's control and its height at xl: the 40px field height, or
// the member's documented exception. Item and List are measured through the controls they hold.
const CONTROLS: [name: string, selector: string, height: number][] = [
  ["custom", "[data-slot=input]", 40],
  ["text", "[data-slot=input]", 40],
  // A Textarea without rows keeps shadcn's 4rem minimum.
  ["note", "[data-slot=textarea]", 64],
  ["isAccepted", ".tenon-form-choice", 40],
  ["isEnabled", ".tenon-form-choice", 40],
  ["city", "[data-slot=input-group]", 40],
  ["colours", "[data-slot=combobox-chips]", 40],
  ["amount", "[data-slot=input]", 40],
  ["time", "[data-slot=input-group]", 40],
  // The track row; the min and max marks sit below it.
  ["budget", "[data-slot=slider]", 40],
  ["birthday", "[data-slot=input-group]", 40],
  ["period", "[data-slot=input-group]", 40],
  ["nickname", "[data-slot=input-group]", 40],
  ["labels", "[data-slot=tag-input]", 40],
  ["unit", "[data-form-control]", 40],
  ["plan", ".tenon-form-choice", 40],
  ["channels", ".tenon-form-choice", 40],
  ["file", "[data-slot=button]", 40],
  // The bordered Cascader box is 1px taller than the field height at every size (33px at medium);
  // its fix is a separate change.
  ["region", "[data-form-control]", 41],
  ["lines[0].name", "[data-slot=input]", 40],
];

it("renders every member's control at the xl height, with its triggers, icons and tags inside", async () => {
  await mountForm(
    <QueryClientProvider client={new QueryClient()}>
      <SizeHarness />
    </QueryClientProvider>,
  );
  await expect.element(page.getByRole("button", { name: "Save" })).toBeVisible();
  expect(CONTROLS).toHaveLength(20);
  for (const [name, selector, height] of CONTROLS) {
    const control = document
      .querySelector(`[data-form-field][data-form-name="${name}"]`)
      ?.querySelector<HTMLElement>(`.tenon-form-control-group ${selector}`);
    if (!control) {
      throw new Error(`Control of ${name} missing`);
    }
    const box = control.getBoundingClientRect();
    expect({ name, height: box.height }).toStrictEqual({ name, height });
    const parts = control.querySelectorAll(
      "svg, button, [data-slot=combobox-chip], [data-slot=tag-chip]",
    );
    for (const part of parts) {
      const inner = part.getBoundingClientRect();
      expect({ name, isInside: inner.top >= box.top && inner.bottom <= box.bottom }).toStrictEqual({
        name,
        isInside: true,
      });
    }
  }
  expect(page.getByRole("button", { name: "Save" }).element().getBoundingClientRect().height).toBe(
    40,
  );
});
