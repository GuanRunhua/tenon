import { useForm } from "@tanstack/react-form";
import { useLayoutEffect, useState } from "react";
import { beforeEach, expect, it } from "vite-plus/test";
import { render as renderComponent } from "vitest-browser-react";
import type { RenderResult } from "vitest-browser-react";

import type {
  TenonFormUploadAttachment as UploadAttachment,
  TenonFormUploadAdapter as UploadAdapter,
} from "../../../types/tenon-form-upload.types.ts";
import { createUploadQueue, isAttachment } from "./upload-queue.util.ts";
type Attachment = UploadAttachment & { kept: string };
const existing: Attachment = { id: "old", originalName: "old.pdf", url: "/old", kept: "extension" };
const initial: { files: unknown[] } = { files: [existing] };
let screen: RenderResult | undefined;
let queue: ReturnType<typeof createUploadQueue<Attachment>>;
let read: () => UploadAttachment[];
let writes: unknown[][];
type Request = {
  name: string;
  signal: AbortSignal;
  progress: (value: { loaded: number; total?: number }) => void;
  resolve: (attachment: Attachment) => void;
  reject: () => void;
  adapter: string;
};
let requests: Request[];
function adapter(name: string): UploadAdapter<Attachment> {
  return (file, { signal, onProgress }) =>
    new Promise((resolve, reject) => {
      requests.push({
        name: file.name,
        signal,
        progress: onProgress,
        resolve,
        reject: () => reject(new Error("request failed")),
        adapter: name,
      });
    });
}
const originalAdapter = adapter("first");
const newAdapter = adapter("latest");
function Harness({
  concurrency = 3,
  multiple = true,
  maxFileCount,
  maxFileSize,
  accept,
  useLatest = false,
}: {
  concurrency?: number;
  multiple?: boolean;
  maxFileCount?: number | null;
  maxFileSize?: number | null;
  accept?: string;
  useLatest?: boolean;
}) {
  const form = useForm({ defaultValues: initial });
  const [owner] = useState(() =>
    createUploadQueue(
      {
        read: () => (multiple ? form.getFieldValue("files") : form.getFieldValue("files")[0]),
        write: (values) => {
          writes.push(values);
          form.setFieldValue("files", values);
        },
        notify: () => {},
      },
      { concurrency, multiple, maxFileCount, maxFileSize, accept },
      useLatest ? newAdapter : originalAdapter,
    ),
  );
  useLayoutEffect(() => {
    queue = owner;
    read = () => {
      const value = form.getFieldValue("files");
      if (!value.every(isAttachment)) {
        throw new Error("Invalid test attachment");
      }
      return value;
    };
    owner.configure(
      { concurrency, multiple, maxFileCount, maxFileSize, accept },
      useLatest ? newAdapter : originalAdapter,
    );
  });
  useLayoutEffect(() => () => owner.retire(), [owner]);
  return (
    <form.Field name="files">
      {(field) => <output>{JSON.stringify(field.state.value)}</output>}
    </form.Field>
  );
}
// Mounts the harness, or rerenders it with new limits so its layout effect reconfigures the queue.
async function render(props: Parameters<typeof Harness>[0] = {}) {
  if (screen) {
    await screen.rerender(<Harness {...props} />);
  } else {
    screen = await renderComponent(<Harness {...props} />);
  }
}
// Before a check that nothing happened: the queue settles an attempt only through promise reactions
// (then, finally, the next start), so the next task begins after all of them have run. Checks that
// something happened poll for it instead.
function drain() {
  return new Promise<void>((resolve) => {
    setTimeout(resolve);
  });
}
function file(name: string, type = "application/pdf", size = 1) {
  return new File([new Uint8Array(size)], name, { type });
}
function result(id: string | number, name = `${id}.pdf`): Attachment {
  return { id, originalName: name, url: `/files/${id}`, kept: "extension" };
}

beforeEach(() => {
  screen = undefined;
  requests = [];
  writes = [];
});
it("enforces cap3 and FIFO, preserves all parallel successes in admission order with native current values", async () => {
  await render();
  queue.admit([file("a"), file("b"), file("c"), file("d")]);
  expect(requests.map((request) => request.name)).toStrictEqual(["a", "b", "c"]);
  requests[1]?.resolve(result("b"));
  await expect
    .poll(() => requests.map((request) => request.name))
    .toStrictEqual(["a", "b", "c", "d"]);
  requests[3]?.resolve(result("d"));
  requests[2]?.resolve(result("c"));
  requests[0]?.resolve(result("a"));
  await expect.poll(() => read().map((item) => item.id)).toStrictEqual(["old", "a", "b", "c", "d"]);
  expect(read()[0]).toBe(existing);
  expect(read().every((item) => "kept" in item && item.kept === "extension")).toBe(true);
  expect(queue.getItems()).toHaveLength(0);
  expect(read().some((item) => "file" in item || "progress" in item || "key" in item)).toBe(false);
});
it("retry joins queue tail, keeps display order, ignores duplicate retry and cancels queued work", async () => {
  await render({ concurrency: 1 });
  queue.admit([file("a"), file("b"), file("c")]);
  requests[0]?.reject();
  await expect.poll(() => queue.getItems()[0]?.state).toBe("failed");
  const failed = queue.getItems().find((item) => item.file.name === "a");
  const cancelled = queue.getItems().find((item) => item.file.name === "c");
  if (!failed || !cancelled) {
    throw new Error("Missing queue fixtures");
  }
  queue.retry(failed.key);
  queue.retry(failed.key);
  queue.remove(cancelled.key);
  requests[1]?.resolve(result("b"));
  await expect.poll(() => requests.map((item) => item.name)).toStrictEqual(["a", "b", "a"]);
  expect(queue.getItems().map((item) => item.file.name)).toStrictEqual(["a"]);
  requests[2]?.resolve(result("a"));
  await expect.poll(() => read().map((item) => item.id)).toStrictEqual(["old", "a", "b"]);
});
it("a failed attempt's late progress cannot report into its retry", async () => {
  await render();
  queue.admit([file("a")]);
  requests[0]?.reject();
  await expect.poll(() => queue.getItems()[0]?.state).toBe("failed");
  const failed = queue.getItems()[0];
  if (!failed) {
    throw new Error("Missing failure");
  }
  queue.retry(failed.key);
  expect(requests).toHaveLength(2);
  requests[0]?.progress({ loaded: 3, total: 10 });
  expect(queue.getItems()[0]?.progress).toBeUndefined();
  requests[1]?.progress({ loaded: 4, total: 10 });
  expect(queue.getItems()[0]?.progress).toStrictEqual({ loaded: 4, total: 10 });
});
it("lower cap drains active work and raising cap starts waiting; only future starts use latest adapter", async () => {
  await render();
  queue.admit([file("a"), file("b"), file("c"), file("d"), file("e")]);
  await render({ concurrency: 1, useLatest: true });
  requests[0]?.resolve(result("a"));
  // The commit settles first; the lower cap then keeps the next file waiting.
  await expect.poll(() => read().map((item) => item.id)).toStrictEqual(["old", "a"]);
  expect(requests).toHaveLength(3);
  await render({ concurrency: 3, useLatest: true });
  expect(requests).toHaveLength(4);
  expect(requests[3]?.adapter).toBe("latest");
  expect(requests.slice(0, 3).every((item) => item.adapter === "first")).toBe(true);
});
it("retired abort-ignoring attempts cannot report or commit and retain physical cap slots until settlement", async () => {
  await render({ concurrency: 1 });
  queue.admit([file("a")]);
  const retired = requests[0];
  if (!retired) {
    throw new Error("Missing attempt");
  }
  queue.retire();
  queue.admit([file("b")]);
  retired.progress({ loaded: 10, total: 10 });
  await drain();
  expect(retired.signal.aborted).toBe(true);
  expect(requests).toHaveLength(1);
  expect(queue.getItems()[0]?.progress).toBeUndefined();
  retired.resolve(result("stale"));
  await expect.poll(() => requests.map((item) => item.name)).toStrictEqual(["a", "b"]);
  expect(read()).toStrictEqual([existing]);
});
it("single replacement keeps A, invalid C keeps B, valid C retires B before eventual success", async () => {
  await render({ multiple: false, maxFileSize: 1 });
  queue.admit([file("b")]);
  const old = requests[0];
  expect(queue.admit([file("invalid", "application/pdf", 2)])[0]?.reason).toBe("size");
  expect(old?.signal.aborted).toBe(false);
  expect(read()).toStrictEqual([existing]);
  queue.admit([file("c")]);
  expect(old?.signal.aborted).toBe(true);
  old?.resolve(result("stale"));
  requests[1]?.reject();
  await expect.poll(() => queue.getItems()[0]?.state).toBe("failed");
  expect(read()).toStrictEqual([existing]);
  expect(queue.getItems().length).toBeGreaterThan(0);
  const failed = queue.getItems()[0];
  if (!failed) {
    throw new Error("Missing failed replacement");
  }
  queue.retry(failed.key);
  requests[2]?.resolve(result("c"));
  await expect.poll(() => read().map((item) => item.id)).toStrictEqual(["c"]);
});
it("partial batches apply type/bytes then ordered capacity, failures reserve slots, successes do not double count", async () => {
  await render({ accept: ".pdf,image/*", maxFileSize: 2, maxFileCount: 3 });
  const rejects = queue.admit([
    file("x.txt", "text/plain"),
    file("big.pdf", "application/pdf", 3),
    file("a.pdf"),
    file("photo", "image/png"),
    file("last.pdf"),
  ]);
  expect(rejects.map((item) => item.reason)).toStrictEqual(["type", "size", "count"]);
  expect(queue.getRejections()).toStrictEqual(rejects);
  requests[0]?.reject();
  requests[1]?.resolve(result("photo"));
  await expect.poll(() => read().map((item) => item.id)).toStrictEqual(["old", "photo"]);
  expect(queue.getItems().length).toBeGreaterThan(0);
  expect(queue.admit([file("extra.pdf")])[0]?.reason).toBe("count");
  const failed = queue.getItems()[0];
  if (!failed) {
    throw new Error("Missing failure");
  }
  queue.remove(failed.key);
  expect(queue.admit([file("extra.pdf")])).toStrictEqual([]);

  // Each selection replaces the previous selection's notices.
  expect(queue.getRejections()).toStrictEqual([]);
  expect(requests).toHaveLength(3);
});
it("admitted retry survives tightened admission and zero boundaries are effective", async () => {
  await render();
  queue.admit([file("a")]);
  requests[0]?.reject();
  await expect.poll(() => queue.getItems()[0]?.state).toBe("failed");
  await render({ maxFileSize: 0, maxFileCount: 0, accept: ".png" });
  const failed = queue.getItems()[0];
  if (!failed) {
    throw new Error("Missing failure");
  }
  queue.retry(failed.key);
  expect(requests).toHaveLength(2);
  expect(queue.admit([file("zero.png", "image/png", 0)])[0]?.reason).toBe("count");
});
it("no total and no callback remain indeterminate; 100% is still temporary until result", async () => {
  await render();
  queue.admit([file("a"), file("b")]);
  expect(queue.getItems().every((item) => item.progress === undefined)).toBe(true);
  requests[0]?.progress({ loaded: 5 });
  requests[1]?.progress({ loaded: 100, total: 100 });
  await drain();
  expect(queue.getItems()[0]?.progress).toStrictEqual({ loaded: 5 });
  expect(queue.getItems()[1]?.state).toBe("uploading");
  expect(read()).toStrictEqual([existing]);
  expect(queue.getItems().length).toBeGreaterThan(0);
});
it("numeric/string identities are distinct; a returned existing ID becomes a notice without overwriting", async () => {
  await render();
  queue.admit([file("a"), file("b"), file("c")]);
  requests[0]?.resolve(result(1));
  requests[1]?.resolve(result("1"));
  requests[2]?.resolve(result("old"));
  await expect.poll(() => read().map((item) => item.id)).toStrictEqual(["old", 1, "1"]);
  expect(read()[0]).toBe(existing);
  expect(queue.getItems()).toStrictEqual([]);
  expect(
    queue.getRejections().map((item) => ({ name: item.file.name, reason: item.reason })),
  ).toStrictEqual([{ name: "c", reason: "duplicate" }]);
  queue.retire();
  expect(queue.getRejections()).toStrictEqual([]);
});
it("single drop batch accepts the first valid replacement and rejects later valid files by capacity", async () => {
  await render({ multiple: false });
  const rejected = queue.admit([file("b.pdf"), file("c.pdf"), file("d.pdf")]);
  expect(rejected.map(({ file, reason }) => ({ name: file.name, reason }))).toStrictEqual([
    { name: "c.pdf", reason: "count" },
    { name: "d.pdf", reason: "count" },
  ]);
  expect(requests.map((request) => request.name)).toStrictEqual(["b.pdf"]);
  expect(requests[0]?.signal.aborted).toBe(false);
  expect(queue.getItems().map((item) => item.file.name)).toStrictEqual(["b.pdf"]);
  expect(read()).toStrictEqual([existing]);
});
it("single batch skips invalid earlier files without consuming its one ordered slot", async () => {
  await render({ multiple: false, accept: ".pdf", maxFileSize: 1 });
  const rejected = queue.admit([
    file("wrong.txt", "text/plain"),
    file("large.pdf", "application/pdf", 2),
    file("b.pdf"),
    file("c.pdf"),
    file("later.txt", "text/plain"),
  ]);
  expect(rejected.map(({ file, reason }) => ({ name: file.name, reason }))).toStrictEqual([
    { name: "wrong.txt", reason: "type" },
    { name: "large.pdf", reason: "size" },
    { name: "c.pdf", reason: "count" },
    { name: "later.txt", reason: "type" },
  ]);
  expect(requests.map((request) => request.name)).toStrictEqual(["b.pdf"]);
  expect(queue.getItems().map((item) => item.file.name)).toStrictEqual(["b.pdf"]);
});
it("single zero count rejects every new candidate and preserves the existing pending replacement", async () => {
  await render({ multiple: false, maxFileCount: 1 });
  queue.admit([file("b.pdf")]);
  const pending = requests[0];
  if (!pending) {
    throw new Error("Missing pending replacement");
  }
  await render({ multiple: false, maxFileCount: 0 });
  expect(
    queue
      .admit([file("c.pdf"), file("d.pdf")])
      .map(({ file, reason }) => ({ name: file.name, reason })),
  ).toStrictEqual([
    { name: "c.pdf", reason: "count" },
    { name: "d.pdf", reason: "count" },
  ]);
  expect(pending.signal.aborted).toBe(false);
  expect(requests).toHaveLength(1);
  expect(queue.getItems().map((item) => item.file.name)).toStrictEqual(["b.pdf"]);
  expect(read()).toStrictEqual([existing]);
});
it("a later single admission still replaces pending work, while a later invalid selection does not", async () => {
  await render({ multiple: false, maxFileSize: 1, concurrency: 1 });
  queue.admit([file("b.pdf"), file("discarded.pdf")]);
  const pending = requests[0];
  if (!pending) {
    throw new Error("Missing first replacement");
  }
  expect(pending.signal.aborted).toBe(false);
  expect(queue.admit([file("invalid.pdf", "application/pdf", 2)])[0]?.reason).toBe("size");
  expect(pending.signal.aborted).toBe(false);
  expect(queue.admit([file("c.pdf")])).toStrictEqual([]);
  expect(pending.signal.aborted).toBe(true);
  expect(
    queue.getItems().map((item) => ({ name: item.file.name, state: item.state })),
  ).toStrictEqual([{ name: "c.pdf", state: "queued" }]);
  expect(requests.map((request) => request.name)).toStrictEqual(["b.pdf"]);
  pending.resolve(result("late-b"));
  await expect
    .poll(() => requests.map((request) => request.name))
    .toStrictEqual(["b.pdf", "c.pdf"]);
  expect(read()).toStrictEqual([existing]);
  requests[1]?.resolve(result("c"));
  await expect.poll(() => read().map((item) => item.id)).toStrictEqual(["c"]);
});
