import { useForm } from "@tanstack/react-form";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import {
  assignment,
  AssignmentHarness,
  button,
  chipTexts,
  combobox,
  createRoleReads,
  i18n,
  input,
  isShown,
  isTextClear,
  mount,
  nameStatusText,
  openMenu,
  option,
  overflowRows,
  readOnlyTexts,
  readStatus,
  removeButton,
  resetSelectHarness,
  waitForElement,
} from "#test/select-form.tsx";
import type { Assignment } from "#test/select-form.tsx";

import { useTenonFormFields } from "../../hooks/use-tenon-form-fields.tsx";
import { TenonForm } from "../../tenon-form.tsx";

afterEach(resetSelectHarness);

// A resolver the test answers by hand, recording the values each read asked for.
function createNameReads() {
  const reads: {
    ids: string[];
    resolve: (options: { value: string; label: string }[]) => void;
    reject: (error: Error) => void;
  }[] = [];
  return {
    reads,
    resolve: (ids: string[]) =>
      new Promise<{ value: string; label: string }[]>((resolve, reject) => {
        reads.push({ ids, resolve, reject });
      }),
    readIds: () => reads.map((read) => read.ids),
  };
}
// What a tag or read-only name shows for a value it cannot name: "Name unavailable", the dot that
// screen readers skip and the value's short reference.
function unnamedText(reference: string) {
  return `${i18n.t("form.nameUnavailable")}·${reference}`;
}
function nameRetries() {
  return document.querySelectorAll<HTMLButtonElement>(
    `button[aria-label="${i18n.t("form.retryNames")}"]`,
  );
}

it("names known values at once and asks the resolver only for missing values, before any list read", async () => {
  const roles = createRoleReads();
  const names = createNameReads();
  const { unmount } = await mount(
    <AssignmentHarness
      read={roles.read}
      initial={{ roleId: null, reviewerIds: ["r-gone", "r-old"], note: "" }}
      resolveNames={names.resolve}
    />,
  );
  expect(roles.reads).toHaveLength(0);
  await expect.poll(names.readIds).toStrictEqual([["r-gone", "r-old"]]);
  // A name still loading shows no reference.
  const loading = i18n.t("form.loadingName");
  expect(chipTexts()).toStrictEqual([loading, loading]);
  names.reads[0]?.resolve([{ value: "r-old", label: "Former editor" }]);
  // A value the successful read did not return stays selected as unavailable, with no Retry.
  await expect.poll(chipTexts).toStrictEqual([unnamedText("r-gone"), "Former editor"]);
  expect(nameRetries()).toHaveLength(0);
  expect(assignment.read().reviewerIds).toStrictEqual(["r-gone", "r-old"]);
  // A value chosen from the list is named by it and asks the resolver nothing.
  await openMenu("Reviewers");
  roles.answer();
  await userEvent.click(option("Auditor"));
  await expect.poll(chipTexts).toStrictEqual([unnamedText("r-gone"), "Former editor", "Auditor"]);
  expect(names.reads).toHaveLength(1);
  await unmount();
  // A single field shows the name state as its input text until the resolver names it.
  const single = createNameReads();
  const singleInitial: Pick<Assignment, "roleId"> = { roleId: "r-x" };
  function SingleHarness() {
    const form = useForm({ defaultValues: singleInitial });
    const { TenonFormSelect } = useTenonFormFields(form);
    return (
      <TenonForm form={form}>
        <TenonFormSelect name="roleId" label="Role" options={[]} selectedOptions={single.resolve} />
      </TenonForm>
    );
  }
  await mount(<SingleHarness />);
  await expect.poll(single.readIds).toStrictEqual([["r-x"]]);
  await expect.element(combobox("Role")).toHaveValue(i18n.t("form.loadingName"));
  single.reads[0]?.resolve([{ value: "r-x", label: "Role X" }]);
  await expect.element(combobox("Role")).toHaveValue("Role X");
});

it("keeps failed names unavailable with one Retry beside the field that reads only them", async () => {
  const roles = createRoleReads();
  const names = createNameReads();
  await mount(
    <AssignmentHarness
      read={roles.read}
      initial={{ roleId: null, reviewerIds: ["r-a"], note: "" }}
      resolveNames={names.resolve}
    />,
  );
  // A reply for an older set of missing values is ignored; the newer read covers both.
  await expect.poll(names.readIds).toStrictEqual([["r-a"]]);
  assignment.setReviewers(["r-a", "r-b"]);
  await expect.poll(names.readIds).toStrictEqual([["r-a"], ["r-a", "r-b"]]);
  names.reads[0]?.resolve([{ value: "r-a", label: "Stale A" }]);
  names.reads[1]?.reject(new Error("offline"));
  await expect.poll(chipTexts).toStrictEqual([unnamedText("r-a"), unnamedText("r-b")]);
  expect(nameRetries()).toHaveLength(1);
  expect(assignment.read().reviewerIds).toStrictEqual(["r-a", "r-b"]);
  // Retry needs no open menu and reads only the values that failed.
  assignment.setReviewers(["r-b"]);
  await expect.poll(chipTexts).toStrictEqual([unnamedText("r-b")]);
  await userEvent.click(button(i18n.t("form.retryNames")));
  await expect.poll(names.readIds).toStrictEqual([["r-a"], ["r-a", "r-b"], ["r-b"]]);
  expect(nameRetries()).toHaveLength(0);
  names.reads[2]?.resolve([{ value: "r-b", label: "Role B" }]);
  await expect.poll(chipTexts).toStrictEqual(["Role B"]);
  expect(roles.reads).toHaveLength(0);
});

it("announces failed and recovered names and keeps focus on the input after Retry", async () => {
  const names = createNameReads();
  await mount(
    <AssignmentHarness
      read={createRoleReads().read}
      initial={{ roleId: null, reviewerIds: ["r-a", "r-b"], note: "" }}
      resolveNames={names.resolve}
    />,
  );
  // Names loading for the first time are silent.
  await expect.poll(names.readIds).toStrictEqual([["r-a", "r-b"]]);
  expect(nameStatusText("Reviewers")).toBe("");
  names.reads[0]?.reject(new Error("offline"));
  await expect.poll(() => nameStatusText("Reviewers")).toBe(i18n.t("form.nameUnavailable"));
  // Pressing Retry from the keyboard removes it, and focus moves to the input without opening it.
  button(i18n.t("form.retryNames")).element().focus();
  await userEvent.keyboard("{Enter}");
  await expect.poll(nameRetries).toHaveLength(0);
  await expect.element(combobox("Reviewers")).toHaveFocus();
  await expect.element(combobox("Reviewers")).toHaveAttribute("aria-expanded", "false");
  expect(nameStatusText("Reviewers")).toBe("");
  // The recovered name is announced, and so is a value the read still could not name.
  names.reads[1]?.resolve([{ value: "r-a", label: "Role A" }]);
  await expect.poll(chipTexts).toStrictEqual(["Role A", unnamedText("r-b")]);
  await expect
    .poll(() => nameStatusText("Reviewers"))
    .toBe(`Role A and ${i18n.t("form.nameUnavailable")}`);
  expect(assignment.read().reviewerIds).toStrictEqual(["r-a", "r-b"]);
});

it("reveals names read on their own after Loading's delay and names a Retry reads at once, silently", async () => {
  const names = createNameReads();
  const initial: Pick<Assignment, "roleId" | "reviewerIds"> = {
    roleId: "r-x",
    reviewerIds: ["r-a"],
  };
  function NamesHarness({ readOnly }: { readOnly?: boolean }) {
    const form = useForm({ defaultValues: initial });
    const { TenonFormSelect } = useTenonFormFields(form);
    return (
      <TenonForm form={form} readOnly={readOnly}>
        <TenonFormSelect name="roleId" label="Role" options={[]} selectedOptions={names.resolve} />
        <TenonFormSelect
          name="reviewerIds"
          label="Reviewers"
          multiple
          options={[]}
          selectedOptions={names.resolve}
        />
      </TenonForm>
    );
  }
  const { unmount } = await mount(<NamesHarness />);
  const role = input("Role");
  // The part of a tag sighted users see.
  const chipName = () => document.querySelector('[data-slot="combobox-chip"] [aria-hidden="true"]');
  const loadingName = i18n.t("form.loadingName");
  // A tag's loading name keeps its place but stays hidden for 300ms, and a single input's text
  // stays clear for the same delay.
  expect(isShown(await waitForElement(chipName))).toBe(false);
  expect(isTextClear(role)).toBe(true);
  expect(role.value).toBe(loadingName);
  await expect.poll(names.readIds).toStrictEqual([["r-x"], ["r-a"]]);
  expect(chipTexts()).toStrictEqual([loadingName]);
  await expect.poll(() => isShown(chipName())).toBe(true);
  await expect.poll(() => isTextClear(role)).toBe(false);
  // Screen readers find the tag's text once, and nothing announces it: Loading adds no live region
  // beside each field's own names region, which stays silent while names load.
  expect(chipName()?.textContent).toBe(loadingName);
  expect(document.querySelector('[data-slot="combobox-chip"] .sr-only')?.textContent).toBe(
    loadingName,
  );
  expect(document.querySelectorAll('.tenon-form-select [role="status"]')).toHaveLength(2);
  expect(nameStatusText("Reviewers")).toBe("");
  // Names a Retry press reads again show their loading at once, still silently.
  for (const read of names.reads) {
    read.reject(new Error("offline"));
  }
  await expect.poll(nameRetries).toHaveLength(2);
  for (const retry of nameRetries()) {
    await userEvent.click(retry);
  }
  await expect.poll(names.readIds).toStrictEqual([["r-x"], ["r-a"], ["r-x"], ["r-a"]]);
  expect(isShown(await waitForElement(chipName))).toBe(true);
  expect(chipTexts()).toStrictEqual([loadingName]);
  expect(role.value).toBe(loadingName);
  expect(isTextClear(role)).toBe(false);
  expect(nameStatusText("Reviewers")).toBe("");
  names.reads[2]?.resolve([{ value: "r-x", label: "Role X" }]);
  names.reads[3]?.resolve([{ value: "r-a", label: "Role A" }]);
  await expect.poll(chipTexts).toStrictEqual(["Role A"]);
  await expect.element(combobox("Role")).toHaveValue("Role X");
  // Read-only display delays names read on its own as well.
  await unmount();
  await mount(<NamesHarness readOnly />);
  const regionNames = () =>
    [...document.querySelectorAll(".tenon-form-read-only")].map((region) =>
      region.querySelector('[aria-hidden="true"]'),
    );
  await vi.waitFor(() => expect(regionNames().every(Boolean)).toBe(true));
  expect(regionNames().map(isShown)).toStrictEqual([false, false]);
  await expect.poll(() => regionNames().map(isShown)).toStrictEqual([true, true]);
});

it("resolves names and offers Retry in read-only display too", async () => {
  const names = createNameReads();
  const { unmount } = await mount(
    <AssignmentHarness
      readOnly
      read={createRoleReads().read}
      initial={{ roleId: "r-x", reviewerIds: [], note: "" }}
      resolveNames={names.resolve}
    />,
  );
  // Without a resolver, a value no option names is unavailable at once.
  const empty = `—${i18n.t("form.emptyValue")}`;
  expect(readOnlyTexts()).toStrictEqual([unnamedText("r-x"), empty]);
  // The field's value group is the only element its label names; the display adds no second one.
  await expect.element(page.getByRole("group", { name: "Role" })).toBeVisible();
  await expect.element(page.getByRole("group", { name: "Reviewers" })).toBeVisible();
  expect(document.querySelectorAll('.tenon-form-read-only [role="group"]')).toHaveLength(0);
  await unmount();
  await mount(
    <AssignmentHarness
      readOnly
      read={createRoleReads().read}
      initial={{ roleId: null, reviewerIds: ["r-x"], note: "" }}
      resolveNames={names.resolve}
    />,
  );
  await expect.poll(names.readIds).toStrictEqual([["r-x"]]);
  names.reads[0]?.reject(new Error("offline"));
  await expect
    .poll(readOnlyTexts)
    .toStrictEqual([empty, `${unnamedText("r-x")}${i18n.t("form.retry")}`]);
  // Pressing Retry from the keyboard removes it, and focus moves to the value group it leaves,
  // which stays outside the Tab order.
  button(i18n.t("form.retryNames")).element().focus();
  await userEvent.keyboard("{Enter}");
  await expect.poll(nameRetries).toHaveLength(0);
  const reviewers = page.getByRole("group", { name: "Reviewers" });
  await expect.element(reviewers).toHaveFocus();
  await expect.element(reviewers).toHaveAttribute("tabindex", "-1");
  names.reads[1]?.resolve([{ value: "r-x", label: "Role X" }]);
  await expect.poll(readOnlyTexts).toStrictEqual([empty, "Role X"]);
  // The display's polite status announces the recovered name.
  await expect
    .poll(() => readStatus(reviewers.element().querySelector('[role="status"]')))
    .toBe("Role X");
});

type Unnamed = {
  ownerId: string | null;
  memberIds: string[];
  rank: number | null;
  isListed: boolean | null;
  code: string;
};
// Values no option names: long IDs that differ only in their tails, a short ID, a number, a
// boolean and the empty string.
const OWNER_ID = "0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b";
const MEMBER_IDS = [
  "0190a1b2-c3d4-7e5f-8a9b-1a2b3c4d5e6f",
  "0190a1b2-c3d4-7e5f-8a9b-9f8e7d6c5b4a",
  "r-x",
];
const UNNAMED_DEFAULTS: Unnamed = {
  ownerId: OWNER_ID,
  memberIds: MEMBER_IDS,
  rank: 7,
  isListed: false,
  code: "",
};
function UnnamedHarness({ readOnly }: { readOnly?: boolean }) {
  const form = useForm({ defaultValues: UNNAMED_DEFAULTS });
  const { TenonFormSelect } = useTenonFormFields(form);
  return (
    <TenonForm form={form} readOnly={readOnly}>
      <TenonFormSelect name="ownerId" label="Owner" options={[]} />
      <TenonFormSelect name="memberIds" label="Members" multiple options={[]} maxTagCount={2} />
      <TenonFormSelect name="rank" label="Rank" options={[{ value: 1, label: "First" }]} />
      <TenonFormSelect name="isListed" label="Listed" options={[{ value: true, label: "Yes" }]} />
      <TenonFormSelect name="code" label="Code" options={[{ value: "a", label: "Alpha" }]} />
    </TenonForm>
  );
}

it("tells unnamed values apart by their short reference in tags, remove names, inputs and read-only display", async () => {
  const { unmount } = await mount(<UnnamedHarness />);
  const unavailable = i18n.t("form.nameUnavailable");
  // Two long IDs show their different tails, with the full value on hover.
  expect(chipTexts()).toStrictEqual([unnamedText("…3c4d5e6f"), unnamedText("…7d6c5b4a")]);
  expect(
    [...document.querySelectorAll('[data-slot="combobox-chip"] [title]')].map((reference) =>
      reference.getAttribute("title"),
    ),
  ).toStrictEqual(MEMBER_IDS.slice(0, 2));
  // Remove buttons read the tag without its hidden dot, so each names a different value.
  await expect.element(removeButton(`${unavailable} …3c4d5e6f`)).toBeVisible();
  await expect.element(removeButton(`${unavailable} …7d6c5b4a`)).toBeVisible();
  // "+n" lists a short ID whole and names its remove button by it.
  await userEvent.click(button(`Members ${i18n.t("form.moreSelected", { count: 1 })}`));
  await expect.poll(overflowRows).toStrictEqual([unnamedText("r-x")]);
  await expect.element(removeButton(`${unavailable} r-x`)).toBeVisible();
  // A single input shows the tag's text, numbers and booleans as written and the empty string
  // quoted, so its reference is never blank.
  await expect.element(combobox("Owner")).toHaveValue(`${unavailable} · …2e3f4a5b`);
  await expect.element(combobox("Rank")).toHaveValue(`${unavailable} · 7`);
  await expect.element(combobox("Listed")).toHaveValue(`${unavailable} · false`);
  await expect.element(combobox("Code")).toHaveValue(`${unavailable} · ""`);
  await unmount();
  await mount(<UnnamedHarness readOnly />);
  expect(readOnlyTexts()).toStrictEqual([
    unnamedText("…2e3f4a5b"),
    `${unnamedText("…3c4d5e6f")}${unnamedText("…7d6c5b4a")}+1`,
    unnamedText("7"),
    unnamedText("false"),
    unnamedText('""'),
  ]);
  expect(document.querySelector(".tenon-form-read-only [title]")?.getAttribute("title")).toBe(
    OWNER_ID,
  );
});
