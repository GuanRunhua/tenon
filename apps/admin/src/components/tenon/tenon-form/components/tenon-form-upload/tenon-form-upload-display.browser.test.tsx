import { beforeEach, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import {
  api,
  button,
  choose,
  existing,
  file,
  pendingRows,
  renderUpload,
  requests,
  resetHarness,
  result,
} from "#test/upload-form.tsx";
import type { Attachment } from "#test/upload-form.tsx";

// Whether the page has requested the address, such as an image source.
function requested(path: string) {
  return performance
    .getEntriesByType("resource")
    .some((entry) => new URL(entry.name).pathname === path);
}

// Every attachment title in display order.
function titles() {
  return [...document.querySelectorAll('[data-slot="attachment-title"]')].map(
    (element) => element.textContent,
  );
}

beforeEach(async () => {
  resetHarness();
  // The old matchMedia stub answered every query false: a fine-pointer desktop.
  await page.viewport(1280, 800);
});

it("composes Provider/Form inheritance and explicit empty/null/zero admission leaves", async () => {
  await renderUpload({
    provider: { upload: { accept: ".pdf", maxFileCount: 0, maxFileSize: 0, concurrency: 1 } },
    config: { upload: { accept: "", maxFileCount: null, maxFileSize: null } },
  });
  expect(document.querySelector('input[type="file"]')?.getAttribute("accept")).toBe("");
  await choose([new File(["x"], "a.txt"), new File(["x"], "b.txt")]);
  expect(requests).toHaveLength(1);
  await renderUpload({ provider: { upload: { maxFileCount: 0 } } });
  await choose([file("c")]);
  await expect.element(page.getByText(/no file slot/)).toBeVisible();
  expect(pendingRows()).toHaveLength(2);
});

it("shows unknown progress and waits for success even at100 percent", async () => {
  await renderUpload();
  await choose([file("a")]);
  const progress = page.getByRole("progressbar", { name: "Upload progress for a" });
  await expect.element(progress).toBeVisible();
  await expect.element(progress).not.toHaveAttribute("aria-valuenow");
  requests[0]?.progress({ loaded: 10, total: 10 });
  await expect.element(progress).toHaveAttribute("aria-valuenow", "100");
  expect(api().read().files).toStrictEqual([existing]);
});

it("allows missing adapters only in effective noneditable modes", async () => {
  await renderUpload({ missing: true, disabled: true });
  // React reports the render error as well as rejecting the render.
  vi.spyOn(console, "error").mockImplementation(() => {});
  await expect(renderUpload({ missing: true })).rejects.toThrow("Editable Upload requires");
});

it("keeps media failures independent from canonical validity and offers readonly viewing", async () => {
  // Module loads fill the resource timing buffer; clearing it records this test's image requests.
  performance.clearResourceTimings();
  await renderUpload();
  // Neither address serves an image on the test server, so the real image loads fail.
  const image: Attachment = {
    ...result("image"),
    mimeType: "image/png",
    thumbnailUrl: "/thumb.png",
  };
  api().replace([image]);
  await renderUpload({ readOnly: true, missing: true });
  // Read-only display offers viewing only: no picker and no removal.
  await expect.element(button("Preview image.pdf")).toBeVisible();
  expect(document.querySelector('input[type="file"]')).toBeNull();
  expect(page.getByRole("button", { name: /^Remove / }).elements()).toHaveLength(0);
  // The failed thumbnail leaves the row's icon in its place.
  await expect.poll(() => requested("/thumb.png")).toBe(true);
  await expect.poll(() => document.querySelector("img")).toBeNull();
  expect(api().read().files).toStrictEqual([image]);
  await userEvent.click(button("Preview image.pdf"));
  const dialog = page.getByRole("dialog");
  await expect.element(dialog).toBeVisible();
  // The preview loads the original address, whose failure offers a retry.
  await expect.element(button("Retry preview")).toBeVisible();
  expect(requested(image.url)).toBe(true);
  await userEvent.click(button("Retry preview"));
  // Retrying mounts the original again, which fails again; focus stays inside the dialog.
  await expect.element(dialog.getByRole("button", { name: "Close" }).first()).toHaveFocus();
  expect(api().read().files).toStrictEqual([image]);
  await renderUpload({ disabled: true });
  await expect.element(dialog).not.toBeInTheDocument();
  expect(document.querySelectorAll("a[href]")).toHaveLength(0);
});

it("keeps failed display position through sibling completion and retry success", async () => {
  await renderUpload();
  await choose([file("a.pdf"), file("b.pdf"), file("c.pdf")]);
  requests[1]?.reject();
  requests[2]?.resolve(result("c"));
  requests[0]?.resolve(result("a"));
  await expect.element(button("Retry b.pdf")).toBeVisible();
  await expect
    .poll(() =>
      api()
        .read()
        .files.map((item) => item.id),
    )
    .toStrictEqual(["old", "a", "c"]);
  await expect.poll(titles).toStrictEqual(["old.pdf", "a.pdf", "b.pdf", "c.pdf"]);
  await userEvent.click(button("Retry b.pdf"));
  await expect.poll(() => requests).toHaveLength(4);
  expect(titles()).toStrictEqual(["old.pdf", "a.pdf", "b.pdf", "c.pdf"]);
  requests[3]?.resolve(result("b"));
  await expect
    .poll(() =>
      api()
        .read()
        .files.map((item) => item.id),
    )
    .toStrictEqual(["old", "a", "b", "c"]);
  await expect.poll(titles).toStrictEqual(["old.pdf", "a.pdf", "b.pdf", "c.pdf"]);
});

it("admits only the first valid single drop candidate and prevents file navigation", async () => {
  await renderUpload({ mode: "nullable" });
  // Headless input cannot drag operating-system files, so the drop carries a real DataTransfer.
  const transfer = new DataTransfer();
  transfer.items.add(new File(["x"], "first.pdf"));
  transfer.items.add(new File(["x"], "second.pdf"));
  const event = new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: transfer });
  page.getByRole("group", { name: "Files" }).element().dispatchEvent(event);
  expect(event.defaultPrevented).toBe(true);
  expect(requests.map((item) => item.file.name)).toStrictEqual(["first.pdf"]);
  expect(requests[0]?.signal.aborted).toBe(false);
  await expect.element(page.getByText(/second\.pdf: no file slot is available/)).toBeVisible();
  expect(api().read().single).toBe(existing);
});
