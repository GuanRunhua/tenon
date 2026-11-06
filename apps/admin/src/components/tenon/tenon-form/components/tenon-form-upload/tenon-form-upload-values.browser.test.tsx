import { beforeEach, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import {
  api,
  button,
  choose,
  existing,
  file,
  harness,
  i18n,
  pendingRows,
  renderUpload,
  requests,
  resetHarness,
  result,
  submitted,
} from "#test/upload-form.tsx";

beforeEach(async () => {
  resetHarness();
  // The old matchMedia stub answered every query false: a fine-pointer desktop.
  await page.viewport(1280, 800);
});

it("opts single removal in through allowClear and keeps nonnullable replacement", async () => {
  await renderUpload({ mode: "nullable" });
  await expect.element(page.getByText("old.pdf")).toBeVisible();
  expect(button("Remove old.pdf").elements()).toHaveLength(0);
  await renderUpload({ mode: "nullable", allowClear: true });
  await expect.element(button("Remove old.pdf")).toBeVisible();
  expect(page.getByText(i18n.t("form.upload.clear")).elements()).toHaveLength(0);
  await userEvent.click(button("Remove old.pdf"));
  await expect.poll(() => api().read().single).toBeNull();
  await renderUpload({ mode: "required" });
  expect(api().read().required).toBe(existing);
  expect(button("Remove old.pdf").elements()).toHaveLength(0);
  await choose([file("replacement.pdf")]);
  await expect.poll(() => requests).toHaveLength(1);
  expect(api().read().required).toBe(existing);
  requests[0]?.resolve(result("replacement"));
  await expect.poll(() => api().read().required.id).toBe("replacement");
});

it("keeps single A until replacement success, including failure and retry", async () => {
  await renderUpload({ mode: "nullable" });
  await choose([file("b.pdf")]);
  await expect.poll(() => requests).toHaveLength(1);
  expect(api().read().single).toBe(existing);
  requests[0]?.reject();
  await expect.element(button("Retry b.pdf")).toBeVisible();
  await api().submit();
  expect(submitted).not.toHaveBeenCalled();
  await userEvent.click(button("Retry b.pdf"));
  await expect.element(button("Remove b.pdf")).toHaveFocus();
  requests[1]?.resolve(result("b"));
  await expect.poll(() => api().read().single?.id).toBe("b");
  await api().submit();
  expect(submitted).toHaveBeenCalledTimes(1);
});

it("preserves optional absence when removing temporary-only work", async () => {
  await renderUpload({ mode: "optional", allowClear: true });
  expect(api().read()).not.toHaveProperty("optional");
  await choose([file("a")]);
  await userEvent.click(button("Remove a"));
  await expect.poll(() => requests[0]?.signal.aborted).toBe(true);
  expect(api().read()).not.toHaveProperty("optional");
});

it("blocks pending-async direct submit from the current queue and recovers its owned error", async () => {
  await renderUpload({ wait: true });
  const submission = api().submit();
  await expect.poll(() => harness.waitStarted).toBe(true);
  await choose([file("a")]);
  harness.release?.();
  await submission;
  expect(submitted).not.toHaveBeenCalled();
  expect(api().errors().flat()).toContain(i18n.t("form.upload.unfinished"));
  requests[0]?.resolve(result("a"));
  await expect.poll(() => api().errors().flat()).not.toContain(i18n.t("form.upload.unfinished"));
  expect(
    api()
      .read()
      .files.map((item) => item.id),
  ).toStrictEqual(["old", "a"]);
});

it("preserves business failure while removing only the queue's own submit blocker", async () => {
  await renderUpload();
  api().replace([result("blocked")]);
  await api().submit();
  expect(api().errors().flat()).toContain("Business failure");
  await choose([file("a")]);
  await api().submit();
  expect(api().errors().flat()).toContain("Business failure");
  expect(api().errors().flat()).toContain(i18n.t("form.upload.unfinished"));
  await userEvent.click(button("Remove a"));
  await expect.poll(() => api().errors().flat()).not.toContain(i18n.t("form.upload.unfinished"));
  expect(api().errors().flat()).toContain("Business failure");
});

// The Item renders no control while hidden or read-only; the member's validity still republishes.
it.each([{ readOnly: true }, { hidden: true }])(
  "republishes the unfinished blocker when a noneditable transition retires the queue %j",
  async (flags) => {
    await renderUpload();
    await choose([file("a")]);
    await expect.poll(() => requests).toHaveLength(1);
    await api().submit();
    expect(api().errors().flat()).toContain(i18n.t("form.upload.unfinished"));
    await renderUpload(flags);
    await expect.poll(() => api().errors().flat()).not.toContain(i18n.t("form.upload.unfinished"));
    expect(submitted).not.toHaveBeenCalled();
  },
);

it("retains malformed canonical objects and permits explicit corrective removal", async () => {
  await renderUpload();
  const broken = [{ id: 1 }, { id: 2 }];
  api().raw(broken);
  await api().submit();
  expect(submitted).not.toHaveBeenCalled();
  expect(api().read().files).toBe(broken);
  await userEvent.click(button("Remove Invalid attachment").first());
  await expect.poll(() => api().read().files).toStrictEqual([{ id: 2 }]);
  await userEvent.click(button("Remove Invalid attachment"));
  await expect.poll(() => api().read().files).toStrictEqual([]);
  await api().submit();
  expect(submitted).toHaveBeenCalledTimes(1);
});

it("repairs malformed nonnullable single metadata through an explicit successful replacement", async () => {
  await renderUpload({ mode: "required" });
  const malformed = { id: "broken" };
  api().rawRequired(malformed);
  await api().submit();
  expect(submitted).not.toHaveBeenCalled();
  await choose([file("replacement.pdf")]);
  await expect.poll(() => requests).toHaveLength(1);
  expect(api().read().required).toBe(malformed);
  await expect.poll(() => pendingRows()).toHaveLength(1);
  requests[0]?.resolve(result("broken"));
  // The returned ID matches the malformed record, so the attempt leaves as a duplicate notice.
  await expect.poll(() => pendingRows()).toHaveLength(0);
  expect(api().read().required).toBe(malformed);
  await choose([file("new-replacement.pdf")]);
  await expect.poll(() => requests).toHaveLength(2);
  requests[1]?.resolve(result("repaired"));
  await expect.poll(() => api().read().required).toStrictEqual(result("repaired"));
  await api().submit();
  expect(submitted).toHaveBeenCalledTimes(1);
});

it("appends independent valid results while retaining raw array members, duplicates and structural blocking", async () => {
  await renderUpload();
  const malformed = { id: "bad" };
  const raw = [malformed, existing, existing];
  api().raw(raw);
  await choose([file("fresh.pdf")]);
  await expect.poll(() => requests).toHaveLength(1);
  const fresh = result("fresh");
  requests[0]?.resolve(fresh);
  await expect.poll(() => api().read().files).toStrictEqual([...raw, fresh]);
  for (const [index, item] of raw.entries()) {
    expect(api().read().files[index]).toBe(item);
  }
  await api().submit();
  expect(submitted).not.toHaveBeenCalled();
  await choose([file("same-id.pdf")]);
  await expect.poll(() => requests).toHaveLength(2);
  requests[1]?.resolve(result("bad"));
  await expect
    .element(page.getByText(i18n.t("form.upload.rejectDuplicate", { name: "same-id.pdf" })))
    .toBeVisible();
  expect(api().read().files).toStrictEqual([...raw, fresh]);
  await expect.poll(() => pendingRows()).toHaveLength(0);
  await api().submit();
  expect(submitted).not.toHaveBeenCalled();
});

it("reports a returned existing ID beside the field without a failed row or submit block", async () => {
  await renderUpload();
  await choose([file("again.pdf")]);
  await expect.poll(() => requests).toHaveLength(1);
  requests[0]?.resolve(result("old"));
  await expect
    .element(page.getByText(i18n.t("form.upload.rejectDuplicate", { name: "again.pdf" })))
    .toBeVisible();
  expect(api().read().files).toStrictEqual([existing]);
  await expect.poll(() => pendingRows()).toHaveLength(0);
  await api().submit();
  expect(submitted).toHaveBeenCalledTimes(1);
});

it("marks later copies of an external duplicate ID and unblocks once one is removed", async () => {
  await renderUpload();
  api().raw([existing, existing]);
  const rows = page.getByRole("list", { name: i18n.t("form.upload.files") }).getByRole("listitem");
  await expect.poll(() => rows.elements()).toHaveLength(2);
  // Only the later copy carries the duplicate status.
  await expect.element(rows.nth(1)).toMatchTextContent(i18n.t("form.upload.duplicate"));
  expect(rows.nth(0).element().textContent).not.toContain(i18n.t("form.upload.duplicate"));
  await expect.element(page.getByText(i18n.t("form.upload.duplicates"))).toBeVisible();
  await api().submit();
  expect(submitted).not.toHaveBeenCalled();
  await userEvent.click(rows.nth(1).getByRole("button", { name: "Remove old.pdf" }));
  await expect.poll(() => api().read().files).toStrictEqual([existing]);
  await expect.poll(() => rows.elements()).toHaveLength(1);
  expect(rows.nth(0).element().textContent).not.toContain(i18n.t("form.upload.duplicate"));
  await api().submit();
  expect(submitted).toHaveBeenCalledTimes(1);
});

it("retains an invalid multiple outer shape, blocks native submit and explains correction before retry", async () => {
  await renderUpload();
  api().raw(existing);
  await api().submit();
  expect(submitted).not.toHaveBeenCalled();
  await choose([file("fresh.pdf")]);
  await expect.poll(() => requests).toHaveLength(1);
  requests[0]?.resolve(result("fresh"));
  await expect
    .element(page.getByText(/Correct the current field value before retrying/))
    .toBeVisible();
  expect(api().read().files).toBe(existing);
  expect(page.getByText(/returned invalid or duplicate/).elements()).toHaveLength(0);
});
