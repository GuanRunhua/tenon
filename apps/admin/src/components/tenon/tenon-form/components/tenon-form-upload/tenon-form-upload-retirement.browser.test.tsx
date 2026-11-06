import { useForm } from "@tanstack/react-form";
import { StrictMode, useLayoutEffect } from "react";
import { beforeEach, expect, it } from "vite-plus/test";
import { page } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import { useTenonFormFields } from "#/components/tenon/tenon-form/hooks/use-tenon-form-fields.tsx";
import { TenonForm } from "#/components/tenon/tenon-form/tenon-form.tsx";
import {
  api,
  choose,
  createAdapter,
  existing,
  file,
  Harness,
  pendingRows,
  Providers,
  renderUpload,
  requests,
  resetHarness,
  result,
} from "#test/upload-form.tsx";
import type { Attachment } from "#test/upload-form.tsx";

// Before a check that a retired attempt changed nothing: the queue settles an attempt only through
// promise reactions, so the next task begins after all of them have run. Checks that something
// happened poll for it instead.
function drain() {
  return new Promise<void>((resolve) => {
    setTimeout(resolve);
  });
}

beforeEach(async () => {
  resetHarness();
  // The old matchMedia stub answered every query false: a fine-pointer desktop.
  await page.viewport(1280, 800);
});

it("preserves own successes and queued siblings, then equal reset retires ignored-abort results", async () => {
  await renderUpload({ concurrency: 1 });
  await choose([file("a"), file("b")]);
  await expect.poll(() => requests).toHaveLength(1);
  requests[0]?.resolve(result("a"));
  await expect.poll(() => requests.map((request) => request.file.name)).toStrictEqual(["a", "b"]);
  api().reset();
  requests[1]?.progress({ loaded: 1, total: 2 });
  requests[1]?.resolve(result("stale"));
  await drain();
  expect(requests[1]?.signal.aborted).toBe(true);
  expect(
    api()
      .read()
      .files.map((item) => item.id),
  ).toStrictEqual(["old", "a"]);
  await expect.poll(() => pendingRows()).toHaveLength(0);
});

it("preserves unrelated updates but external replacement wins over pending work", async () => {
  await renderUpload();
  await choose([file("a")]);
  api().unrelated();
  await expect.poll(() => requests).toHaveLength(1);
  expect(requests[0]?.signal.aborted).toBe(false);
  api().replace([]);
  requests[0]?.resolve(result("stale"));
  await drain();
  expect(api().read().files).toStrictEqual([]);
  expect(requests[0]?.signal.aborted).toBe(true);
});

it.each([{ readOnly: true }, { disabled: true }, { hidden: true }])(
  "retires temporary work on noneditable transitions %j",
  async (flags) => {
    await renderUpload();
    await choose([file("a")]);
    await expect.poll(() => requests).toHaveLength(1);
    await renderUpload(flags);
    expect(requests[0]?.signal.aborted).toBe(true);
    requests[0]?.resolve(result("stale"));
    await drain();
    expect(api().read().files).toStrictEqual([existing]);
    await renderUpload();
    await expect.element(page.getByText("old.pdf")).toBeVisible();
    expect(pendingRows()).toHaveLength(0);
  },
);

it("retires old bindings and unmounted callbacks", async () => {
  await renderUpload();
  await choose([file("a")]);
  await expect.poll(() => requests).toHaveLength(1);
  await renderUpload({ mode: "nullable" });
  requests[0]?.resolve(result("stale"));
  await drain();
  expect(api().read().single).toBe(existing);
  expect(requests[0]?.signal.aborted).toBe(true);
});

it("active adapter identity remains captured while queued starts use the latest callback", async () => {
  await renderUpload({ concurrency: 1 });
  await choose([file("a"), file("b")]);
  await expect.poll(() => requests).toHaveLength(1);
  await renderUpload({ concurrency: 1, adapter: "latest" });
  requests[0]?.resolve(result("a"));
  await expect
    .poll(() => requests.map((request) => request.adapter))
    .toStrictEqual(["first", "latest"]);
});

it("retires pending work when an external assignment replaces an optional attachment with undefined", async () => {
  await renderUpload({ mode: "optional" });
  await choose([file("a")]);
  await expect.poll(() => requests).toHaveLength(1);
  requests[0]?.resolve(result("a"));
  await expect.poll(() => api().read().optional?.id).toBe("a");
  await choose([file("b")]);
  await expect.poll(() => requests).toHaveLength(2);
  api().replaceOptional(undefined);
  requests[1]?.resolve(result("stale"));
  await drain();
  expect(requests[1]?.signal.aborted).toBe(true);
  expect(api().read().optional).toBeUndefined();
});

it("keeps admission feedback and queue state through native StrictMode setup cleanup", async () => {
  await render(
    <StrictMode>
      <Harness config={{ upload: { maxFileCount: 2 } }} />
    </StrictMode>,
    { wrapper: Providers },
  );
  await choose([file("a"), file("b")]);
  await expect.element(page.getByText(/b: no file slot is available/)).toBeVisible();
  expect(requests).toHaveLength(1);
  expect(pendingRows()).toHaveLength(1);
  requests[0]?.resolve(result("a"));
  await expect
    .poll(() =>
      api()
        .read()
        .files.map((item) => item.id),
    )
    .toStrictEqual(["old", "a"]);
});

it("gives two native fields independent queues and physical concurrency limits", async () => {
  let read: (() => { first: Attachment[]; second: Attachment[] }) | undefined;
  function Twin() {
    const values: { first: Attachment[]; second: Attachment[] } = { first: [], second: [] };
    const form = useForm({ defaultValues: values });
    const { TenonFormUpload: Upload } = useTenonFormFields(form);
    const upload = createAdapter("shared");
    useLayoutEffect(() => {
      read = () => form.state.values;
    });
    return (
      <TenonForm form={form}>
        <Upload name="first" label="First" multiple concurrency={1} upload={upload} />
        <Upload name="second" label="Second" multiple concurrency={1} upload={upload} />
      </TenonForm>
    );
  }
  await render(<Twin />, { wrapper: Providers });
  await choose([file("a"), file("b")], 0);
  await choose([file("x"), file("y")], 1);
  expect(requests.map((request) => request.file.name)).toStrictEqual(["a", "x"]);
  requests[0]?.resolve(result("a"));
  await expect
    .poll(() => requests.map((request) => request.file.name))
    .toStrictEqual(["a", "x", "b"]);
  expect(requests[1]?.signal.aborted).toBe(false);
  expect(read?.()).toStrictEqual({ first: [result("a")], second: [] });
});
