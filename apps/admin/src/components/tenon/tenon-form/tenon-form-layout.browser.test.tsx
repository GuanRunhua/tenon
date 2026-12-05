import { useForm } from "@tanstack/react-form";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { FormPresentation } from "#/components/form/form-presentation/form-presentation.tsx";
import { DEFAULT_FORM_PRESENTATION } from "#/components/form/form-presentation/hooks/use-form-presentation.ts";
import { Input } from "#/components/ui/input.tsx";
import { DEFAULT_APPEARANCE } from "#/lib/constants/appearance.constants.ts";
import { applyAccountAppearance } from "#/lib/instances/appearance.instance.ts";
import {
  ConfigConsumer,
  DEFAULTS,
  emailInput,
  fieldMounts,
  Harness,
  LegacyConfigConsumer,
  mountForm,
  readConfig,
  resetHarness,
} from "#test/tenon-form.tsx";

import { TenonFormConfigProvider } from "./components/tenon-form-config-provider/tenon-form-config-provider.tsx";
import { useTenonFormFields } from "./hooks/use-tenon-form-fields.tsx";
import { useTenonForm } from "./hooks/use-tenon-form.ts";
import { TenonForm } from "./tenon-form.tsx";
import { resolveDescriptionConfig } from "./utils/description-config.util.ts";

beforeEach(async () => {
  resetHarness();
  await page.viewport(1280, 800);
});
afterEach(() => {
  applyAccountAppearance(null);
  vi.restoreAllMocks();
});

function rowOf(element: Element) {
  const row = element.closest<HTMLElement>("[data-form-field]");
  if (!row) {
    throw new Error("Field row missing");
  }
  return row;
}
// Whether the row's label sits beside its control, rather than above it.
function isSideBySide(row: HTMLElement) {
  const label = row.querySelector(".tenon-form-label-text")?.getBoundingClientRect();
  const control = row.querySelector(".tenon-form-control-group")?.getBoundingClientRect();
  return Boolean(label && control && label.right <= control.left && label.bottom > control.top);
}
// The row width a test sets on the render container, as a resized page column would.
function setColumnWidth(screen: { container: HTMLElement }, width: number) {
  screen.container.style.width = `${width}px`;
}

it("observes the current row after initially hidden and hide-show transitions", async () => {
  const screen = await mountForm(<Harness hidden />);
  setColumnWidth(screen, 480);
  await mountForm(<Harness />);
  const firstRow = rowOf(emailInput.element());
  await expect.poll(() => firstRow.getAttribute("data-form-effective-layout")).toBe("horizontal");
  expect(isSideBySide(firstRow)).toBe(true);
  // Only the observer sees a column resize; React renders nothing. Just below the narrowest width
  // that fits, the short label keeps its size, so only the row's own observation sees the change.
  const fontSize = Number.parseFloat(getComputedStyle(firstRow).fontSize);
  const control = firstRow.querySelector(".tenon-form-control-group")?.getBoundingClientRect();
  const offset = (control?.left ?? 0) - firstRow.getBoundingClientRect().left;
  setColumnWidth(screen, offset + fontSize * 13 - 2);
  await expect.poll(() => firstRow.getAttribute("data-form-effective-layout")).toBe("stacked");
  setColumnWidth(screen, 480);
  await expect.poll(() => firstRow.getAttribute("data-form-effective-layout")).toBe("horizontal");
  setColumnWidth(screen, 200);
  await expect.poll(() => firstRow.getAttribute("data-form-effective-layout")).toBe("stacked");
  expect(isSideBySide(firstRow)).toBe(false);
  await mountForm(<Harness hidden />);
  await mountForm(<Harness />);
  const nextRow = rowOf(emailInput.element());
  expect(nextRow).not.toBe(firstRow);
  await expect.poll(() => nextRow.getAttribute("data-form-effective-layout")).toBe("stacked");
  setColumnWidth(screen, 480);
  await expect.poll(() => nextRow.getAttribute("data-form-effective-layout")).toBe("horizontal");
  expect(isSideBySide(nextRow)).toBe(true);
  expect(fieldMounts.get("email")).toHaveLength(1);
  await expect.element(emailInput).toHaveValue(DEFAULTS.email);
});

// Every row's label column width, as the form publishes it for its layout.
function labelWidths() {
  return [...document.querySelectorAll<HTMLElement>("[data-form-field]")]
    .filter((row) => row.checkVisibility())
    .map((row) => row.style.getPropertyValue("--form-label-width"));
}
// The label's own text span inside its tooltip trigger, which is what truncates.
function labelText(row: HTMLElement) {
  const text = row.querySelector<HTMLElement>(".tenon-form-label-text > span");
  if (!text) {
    throw new Error("Label text missing");
  }
  return text;
}
// Whether the text is wider than its box, fractions included: scrollWidth and clientWidth round
// them away, yet a fraction of a pixel already paints an ellipsis.
function isTruncated(row: HTMLElement) {
  const text = labelText(row);
  const content = document.createRange();
  content.selectNodeContents(text);
  return content.getBoundingClientRect().width > text.getBoundingClientRect().width;
}
function rowAt(index: number) {
  const row = rows()[index];
  if (!row) {
    throw new Error(`Field row ${index} missing`);
  }
  return row;
}
// The width an untruncated label shows: the label shrinks to its text, and the tail after it holds
// the colon and marks, so a column that leaves the label whole and matches this width is exactly
// its natural width.
function naturalWidth(row: HTMLElement) {
  const region = row.querySelector(".tenon-form-label")?.parentElement;
  if (!region) {
    throw new Error("Field label missing");
  }
  let width = 0;
  for (const part of region.children) {
    width += part.getBoundingClientRect().width;
  }
  return width;
}
// Whether a label column is exactly as wide as the given natural width: the form rounds it up to
// whole pixels, so the column may exceed it by up to 1px; the bound leaves room for subpixel noise.
function fits(column: string | undefined, natural: number) {
  const excess = Number.parseFloat(column ?? "") - natural;
  return excess >= 0 && excess < 2;
}
function rows() {
  return [...document.querySelectorAll<HTMLElement>("[data-form-field]")].filter((row) =>
    row.checkVisibility(),
  );
}

it("sizes horizontal labels to the widest natural label, capped, with ellipsis beyond the cap", async () => {
  await mountForm(<Harness profile={{ layout: "horizontal" }} />);
  // Every visible row uses one natural width, narrower than the fixed default, at which even the
  // widest label is whole: the widest natural label.
  await expect
    .poll(() => {
      const widths = new Set(labelWidths());
      return widths.size === 1 && fits([...widths][0], Math.max(...rows().map(naturalWidth)));
    })
    .toBe(true);
  const [auto] = labelWidths();
  expect(Number.parseFloat(auto ?? "")).toBeLessThan(DEFAULT_FORM_PRESENTATION.labelWidth);
  expect(rows().map(isTruncated)).toStrictEqual([false, false]);
  // A label wider than the cap takes the cap and an ellipsis.
  await mountForm(
    <Harness
      profile={{ layout: "horizontal", hasColon: false }}
      emailLabel="Email address for every account notification"
    />,
  );
  await expect.poll(labelWidths).toStrictEqual(["240px", "240px"]);
  const emailRow = rowOf(emailInput.element());
  await expect.poll(() => emailRow.getAttribute("data-form-effective-wrap")).toBe("ellipsis");
  expect(isTruncated(emailRow)).toBe(true);
  applyAccountAppearance({
    id: "form-test",
    isPasswordSetupRequired: false,
    preferences: { ...DEFAULT_APPEARANCE, form: { labelWidth: 160 } },
  });
  await expect.poll(labelWidths).toStrictEqual(["160px", "160px"]);
  await mountForm(
    <Harness
      profile={{ layout: "horizontal", hasColon: false, labelWidth: 144 }}
      emailLabel="Email address for every account notification"
    />,
  );
  await expect.poll(labelWidths).toStrictEqual(["144px", "144px"]);
});

it("sizes automatic labels to their settled width while an opening popup is still scaled down", async () => {
  // A dialog opens from scale(0.94); a smaller scale makes a column sized from scaled rects
  // miss by several pixels instead of a rounding-sized fraction of one.
  await mountForm(
    <div data-testid="popup" style={{ transform: "scale(0.5)" }}>
      <Harness profile={{ layout: "horizontal" }} />
    </div>,
  );
  await expect
    .poll(() =>
      labelWidths().every((width) => width !== `${DEFAULT_FORM_PRESENTATION.labelWidth}px`),
    )
    .toBe(true);
  // The transition ends without a resize or a render, so nothing measures again.
  page.getByTestId("popup").element().setAttribute("style", "");
  expect(rows().map(isTruncated)).toStrictEqual([false, false]);
});

// Optional fields without colons: nothing but the text sets each column.
function PlainLabelsHarness() {
  const form = useForm({ defaultValues: { name: "", locale: "", phone: "", title: "" } });
  const { TenonFormInput } = useTenonFormFields(form);
  return (
    <TenonForm form={form} labelWidth="auto" hasColon={false}>
      <TenonFormInput name="name" label="Name" labelGroup="name" />
      <TenonFormInput name="locale" label="Locale" labelGroup="locale" />
      <TenonFormInput name="phone" label="Phone" labelGroup="phone" />
      <TenonFormInput name="title" label="Title" labelGroup="title" />
    </TenonForm>
  );
}

it("keeps a label whole when its text alone has a fractional width", async () => {
  await mountForm(<PlainLabelsHarness />);
  await expect
    .poll(() =>
      labelWidths().every((width) => width !== `${DEFAULT_FORM_PRESENTATION.labelWidth}px`),
    )
    .toBe(true);
  expect(rows().map(isTruncated)).toStrictEqual([false, false, false, false]);
});

// One native form can regroup its existing fields without changing their value or DOM identity.
function LabelGroupsHarness({ regroup = false, hidden = false, cap = 60 } = {}) {
  const form = useForm({ defaultValues: { first: "one", second: "two", third: "three" } });
  const { TenonFormInput } = useTenonFormFields(form);
  return (
    <TenonForm form={form} labelWidth="auto" labelWidthMax={cap} hasColon={false}>
      <TenonFormInput name="first" label="One" labelGroup="left" />
      <TenonFormInput
        name="second"
        label="Longest label"
        labelGroup={regroup ? "left" : "right"}
        hidden={hidden}
      />
      <TenonFormInput name="third" label="Three" labelGroup={regroup ? "right" : "left"} />
    </TenonForm>
  );
}

it("isolates automatic label groups and cap while regrouping existing native fields", async () => {
  const px = (value: string | undefined) => Number.parseFloat(value ?? "");
  await mountForm(<LabelGroupsHarness />);
  // One and Three share the left column at Three's width; Longest alone takes the 60px cap.
  await expect.poll(() => labelWidths()[1]).toBe("60px");
  let [one, longest, three] = labelWidths();
  expect(one).toBe(three);
  expect(px(one)).toBeLessThan(60);
  expect(fits(three, naturalWidth(rowAt(2)))).toBe(true);
  expect(isTruncated(rowAt(1))).toBe(true);
  const first = page.getByRole("textbox", { name: "One" });
  const original = first.element();
  await userEvent.click(first);
  await mountForm(<LabelGroupsHarness regroup cap={160} />);
  // One joins Longest at its full width; Three alone keeps its own.
  await expect.poll(() => labelWidths()[0]).toBe(labelWidths()[1]);
  [one, longest, three] = labelWidths();
  expect(px(longest)).toBeGreaterThan(60);
  expect(px(longest)).toBeLessThan(160);
  expect(fits(longest, naturalWidth(rowAt(1)))).toBe(true);
  expect(isTruncated(rowAt(1))).toBe(false);
  expect(px(three)).toBeLessThan(px(longest));
  expect(first.element()).toBe(original);
  await expect.element(first).toHaveFocus();
  await expect.element(first).toHaveValue("one");
  await mountForm(<LabelGroupsHarness regroup hidden cap={160} />);
  // Without Longest, One and Three sit in separate groups at their own widths.
  await expect.poll(() => labelWidths()).toHaveLength(2);
  await expect.poll(() => px(labelWidths()[0])).toBeLessThan(px(labelWidths()[1]));
  await mountForm(<LabelGroupsHarness cap={160} />);
  await expect.poll(() => labelWidths()).toHaveLength(3);
  await expect.poll(() => labelWidths()[0]).toBe(labelWidths()[2]);
  expect(px(labelWidths()[1])).toBe(px(longest));
  expect(px(labelWidths()[0])).toBe(px(three));
});

it("counts a label-inline-end description trigger when deciding whether an inline row stacks", async () => {
  // Without a trigger, find the narrowest column at which the inline row still fits.
  const screen = await mountForm(
    <Harness
      profile={{ layout: "inline" }}
      instructions={{ content: "Inline explanation", position: "control-block-end" }}
    />,
  );
  const row = () => rowOf(emailInput.element());
  await expect.poll(() => row().getAttribute("data-form-effective-layout")).toBe("inline");
  const fontSize = Number.parseFloat(getComputedStyle(row()).fontSize);
  const control = row().querySelector(".tenon-form-control-group")?.getBoundingClientRect();
  const fits = (control?.left ?? 0) - row().getBoundingClientRect().left + fontSize * 13 + 4;
  setColumnWidth(screen, fits);
  await expect.poll(() => row().getBoundingClientRect().width).toBe(fits);
  expect(row().getAttribute("data-form-effective-layout")).toBe("inline");
  // At that width the label-end trigger, beside the label, no longer leaves room for the control.
  await mountForm(
    <Harness
      profile={{ layout: "inline" }}
      instructions={{ content: "Inline explanation", type: "tooltip" }}
    />,
  );
  await expect.poll(() => row().getAttribute("data-form-effective-layout")).toBe("stacked");
});

it("names the actual description dialog and retains its persistent explanation", async () => {
  await mountForm(
    <Harness instructions={{ content: "Persistent explanation", type: "tooltip" }} />,
  );
  const trigger = page.getByRole("button", { name: /Email/ });
  await userEvent.click(trigger);
  const popup = page.getByRole("dialog");
  await expect.element(popup).toHaveTextContent("Persistent explanation");
  await expect
    .element(popup)
    .toHaveAccessibleName(trigger.element().getAttribute("aria-label") ?? "");
  expect(trigger.element().getAttribute("aria-controls")).toBe(popup.element().id);
});

it("uses the shadcn control scale for Tenon while legacy presentation keeps its own", async () => {
  // The actual rendered control heights on a fine pointer.
  const legacyInput = page.getByRole("textbox", { name: "Legacy" });
  await mountForm(
    <>
      <Harness />
      <FormPresentation>
        <Input aria-label="Legacy" />
      </FormPresentation>
    </>,
  );
  await expect.poll(() => emailInput.element().getBoundingClientRect().height).toBe(32);
  expect(legacyInput.element().getBoundingClientRect().height).toBe(40);
  await mountForm(
    <>
      <Harness profile={{ size: "small" }} />
      <FormPresentation>
        <Input aria-label="Legacy" />
      </FormPresentation>
    </>,
  );
  await expect.poll(() => emailInput.element().getBoundingClientRect().height).toBe(28);
  expect(legacyInput.element().getBoundingClientRect().height).toBe(40);
  await mountForm(<Harness profile={{ size: "large" }} />);
  await expect.poll(() => emailInput.element().getBoundingClientRect().height).toBe(36);
});

it("keeps Tenon and legacy FormPresentation scopes independent in both directions", async () => {
  await mountForm(
    <FormPresentation profile={{ layout: "inline" }}>
      <TenonFormConfigProvider hasColon={false}>
        <ConfigConsumer />
        <LegacyConfigConsumer />
      </TenonFormConfigProvider>
    </FormPresentation>,
  );
  expect(readConfig("Tenon config")).toMatchObject({
    layout: DEFAULT_FORM_PRESENTATION.layout,
    hasColon: false,
  });
  expect(readConfig("Legacy config")).toMatchObject({
    layout: "inline",
    hasColon: DEFAULT_FORM_PRESENTATION.hasColon,
  });
});

it("has no provider DOM and preserves sparse, default-equal, false, zero and undefined intent", async () => {
  applyAccountAppearance({
    id: "form-config-test",
    isPasswordSetupRequired: false,
    preferences: {
      ...DEFAULT_APPEARANCE,
      form: { layout: "inline", hasColon: false, labelWidth: 144 },
    },
  });
  const screen = await mountForm(
    <TenonFormConfigProvider layout="vertical" labelWidth={0} readOnly select={{ virtual: true }}>
      <TenonFormConfigProvider
        layout={undefined}
        hasColon
        readOnly={false}
        select={{ virtual: false }}
      >
        <ConfigConsumer />
      </TenonFormConfigProvider>
    </TenonFormConfigProvider>,
  );
  expect(screen.container.children).toHaveLength(1);
  expect(screen.container.firstElementChild?.tagName).toBe("OUTPUT");
  expect(readConfig("Tenon config")).toMatchObject({
    layout: "vertical",
    labelWidth: 0,
    hasColon: true,
    readOnly: false,
    select: { virtual: false },
  });
});

it("lets a declared description position select its kind beneath an inherited tooltip", async () => {
  await mountForm(
    <Harness
      profile={{ description: { type: "tooltip" } }}
      instructions={{ content: "Below label", position: "label-block-end" }}
    />,
  );
  // The text sits in the label region, under the label rather than in a popup.
  const description = page.getByText("Below label");
  await expect.element(description).toBeVisible();
  expect(description.element().closest(".tenon-form-label-region")).not.toBeNull();
  const label = rowOf(emailInput.element()).querySelector(".tenon-form-label-text");
  expect(description.element().getBoundingClientRect().top).toBeGreaterThanOrEqual(
    label?.getBoundingClientRect().bottom ?? Number.POSITIVE_INFINITY,
  );
  expect(
    resolveDescriptionConfig(
      { type: "tooltip", position: "control-inline-end" },
      { position: "control-block-end" },
    ),
  ).toStrictEqual({ type: "text", position: "control-block-end" });
});

it("leaf-merges Cascader search without losing explicit false or sibling configuration", async () => {
  await mountForm(
    <TenonFormConfigProvider cascader={{ showSearch: false }} select={{ virtual: true }}>
      <TenonFormConfigProvider cascader={{ showSearch: undefined }}>
        <ConfigConsumer />
      </TenonFormConfigProvider>
    </TenonFormConfigProvider>,
  );
  expect(readConfig("Tenon config")).toMatchObject({
    cascader: { showSearch: false },
    select: { virtual: true },
  });
});

// A caller's function ref on the semantic form, across a parent render with a new label.
function RefHarness({
  formRef,
  label,
}: {
  formRef: (element: HTMLFormElement | null) => void;
  label: string;
}) {
  const form = useForm({ defaultValues: { email: "" } });
  const { TenonFormInput } = useTenonFormFields(form);
  return (
    <TenonForm form={form} ref={formRef}>
      <TenonFormInput name="email" label={label} />
    </TenonForm>
  );
}

it("attaches a caller's function ref once across renders", async () => {
  const formRef = vi.fn<(element: HTMLFormElement | null) => void>();
  await mountForm(<RefHarness formRef={formRef} label="Email" />);
  await mountForm(<RefHarness formRef={formRef} label="Work email" />);
  await expect.element(page.getByRole("textbox", { name: "Work email" })).toBeVisible();
  expect(formRef).toHaveBeenCalledOnce();
  expect(formRef.mock.calls[0]?.[0]).toBeInstanceOf(HTMLFormElement);
});

// A password field with a label action, beside a label-less List that declares one too and keeps
// a label region for its description.
function LabelActionHarness({
  layout,
  labelWidth,
  label = "Password",
}: {
  layout: "horizontal" | "vertical";
  labelWidth?: number;
  label?: string;
}) {
  const form = useTenonForm({
    defaultValues: { password: "", lines: [{ name: "" }] },
    onSubmit: () => undefined,
  });
  return (
    <TenonForm form={form} layout={layout} labelWidth={labelWidth}>
      <form.Input name="password" label={label} labelAction={<span>Recover</span>} />
      <form.List
        name="lines"
        labelAction={<span>List action</span>}
        description={{ content: "Line help", position: "label-block-end" }}
      >
        {({ rows }) =>
          rows.map((row) => {
            const name: `lines[${number}].name` = row.getFieldName("name");
            return <form.Input key={row.key} name={name} label="Line" />;
          })
        }
      </form.List>
    </TenonForm>
  );
}

it("puts a label action at the end of the label row, outside the label, in every wrap mode", async () => {
  const action = page.getByText("Recover");
  const parts = () => {
    const box = action.element().closest<HTMLElement>("[data-form-label-action]");
    const row = box?.closest<HTMLElement>(".tenon-form-label-row");
    const label = row?.querySelector<HTMLElement>(".tenon-form-label");
    if (!box || !row || !label) {
      throw new Error("Label action row missing");
    }
    return { box: box.getBoundingClientRect(), row, label };
  };
  // The action ends the row on the label's line, after the label's own box.
  const expectAtRowEnd = () => {
    const { box, row, label } = parts();
    const labelBox = label.getBoundingClientRect();
    expect(box.right).toBeCloseTo(row.getBoundingClientRect().right, 0);
    expect(labelBox.right).toBeLessThanOrEqual(box.left);
    expect(box.top).toBeLessThan(labelBox.bottom);
    expect(box.bottom).toBeGreaterThan(labelBox.top);
  };
  const screen = await mountForm(<LabelActionHarness layout="vertical" />);
  await expect.element(action).toBeVisible();
  expect(rowOf(action.element()).getAttribute("data-form-effective-wrap")).toBe("wrap");
  expect(action.element().closest("label")).toBeNull();
  expectAtRowEnd();
  // A label-less List shows no action, even where its description keeps a label region.
  await expect.element(page.getByText("Line help")).toBeVisible();
  expect(page.getByText("List action").elements()).toHaveLength(0);
  // At a narrow width the label wraps inside its own box, and the action keeps the row's end.
  setColumnWidth(screen, 220);
  await mountForm(
    <LabelActionHarness layout="vertical" label="Current account password on this device" />,
  );
  await expect.poll(() => parts().label.getBoundingClientRect().height).toBeGreaterThan(30);
  expectAtRowEnd();
  // Beside the control, the action stays in the label column, in wrap and ellipsis modes alike.
  setColumnWidth(screen, 640);
  await mountForm(<LabelActionHarness layout="horizontal" labelWidth={200} />);
  await expect
    .poll(() => rowOf(action.element()).getAttribute("data-form-effective-wrap"))
    .toBe("wrap");
  expectAtRowEnd();
  await mountForm(<LabelActionHarness layout="horizontal" />);
  const field = rowOf(action.element());
  await expect.poll(() => field.getAttribute("data-form-effective-wrap")).toBe("ellipsis");
  expectAtRowEnd();
  const control = field.querySelector(".tenon-form-control-group")?.getBoundingClientRect();
  expect(parts().box.right).toBeLessThanOrEqual(control?.left ?? 0);
  // The automatic column counts the action, so the label is not truncated beside it.
  const text = field.querySelector<HTMLElement>(".tenon-form-label-text > span");
  expect(text?.scrollWidth).toBeLessThanOrEqual(text?.clientWidth ?? 0);
  // Clicking the action leaves the control unfocused, as it sits outside the label.
  await userEvent.click(action);
  expect(document.activeElement).not.toBe(
    page.getByRole("textbox", { name: /^Password/ }).element(),
  );
});
