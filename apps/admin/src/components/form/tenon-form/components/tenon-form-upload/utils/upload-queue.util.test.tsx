// @vitest-environment jsdom
import { useForm } from "@tanstack/react-form";
import { act, useLayoutEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";

import type {
  TenonFormUploadAttachment as UploadAttachment,
  TenonFormUploadAdapter as UploadAdapter,
} from "../../../types/tenon-form-upload.types.ts";
import {
  createUploadQueue,
  isAttachment,
  getUploadValueIssue,
  isSafeFileUrl,
} from "./upload-queue.util.ts";
type Attachment = UploadAttachment & { kept: string };
const existing: Attachment = { id: "old", originalName: "old.pdf", url: "/old", kept: "extension" };
const initial: { files: unknown[] } = { files: [existing] };
let root: ReturnType<typeof createRoot> | undefined;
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
async function render(props: Parameters<typeof Harness>[0] = {}) {
  if (!root) {
    const container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
  }
  await act(async () => root?.render(<Harness {...props} />));
}
function file(name: string, type = "application/pdf", size = 1) {
  return new File([new Uint8Array(size)], name, { type });
}
function result(id: string | number, name = `${id}.pdf`): Attachment {
  return { id, originalName: name, url: `/files/${id}`, kept: "extension" };
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  requests = [];
  writes = [];
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});
it("enforces cap3 and FIFO, preserves all parallel successes in admission order with native current values", async () => {
  await render();
  await act(async () => {
    queue.admit([file("a"), file("b"), file("c"), file("d")]);
  });
  expect(requests.map((request) => request.name)).toStrictEqual(["a", "b", "c"]);
  await act(async () => {
    requests[1]?.resolve(result("b"));
  });
  expect(requests.map((request) => request.name)).toStrictEqual(["a", "b", "c", "d"]);
  await act(async () => {
    requests[3]?.resolve(result("d"));
    requests[2]?.resolve(result("c"));
    requests[0]?.resolve(result("a"));
  });
  expect(read().map((item) => item.id)).toStrictEqual(["old", "a", "b", "c", "d"]);
  expect(read()[0]).toBe(existing);
  expect(read().every((item) => "kept" in item && item.kept === "extension")).toBe(true);
  expect(queue.getItems()).toHaveLength(0);
  expect(read().some((item) => "file" in item || "progress" in item || "key" in item)).toBe(false);
});
it("retry joins queue tail, keeps display order, ignores duplicate retry and cancels queued work", async () => {
  await render({ concurrency: 1 });
  await act(async () => {
    queue.admit([file("a"), file("b"), file("c")]);
  });
  await act(async () => {
    requests[0]?.reject();
  });
  const failed = queue.getItems().find((item) => item.file.name === "a");
  const cancelled = queue.getItems().find((item) => item.file.name === "c");
  if (!failed || !cancelled) {
    throw new Error("Missing queue fixtures");
  }
  await act(async () => {
    queue.retry(failed.key);
    queue.retry(failed.key);
    queue.remove(cancelled.key);
    requests[1]?.resolve(result("b"));
  });
  expect(requests.map((item) => item.name)).toStrictEqual(["a", "b", "a"]);
  expect(queue.getItems().map((item) => item.file.name)).toStrictEqual(["a"]);
  await act(async () => {
    requests[2]?.resolve(result("a"));
  });
  expect(read().map((item) => item.id)).toStrictEqual(["old", "a", "b"]);
});
it("lower cap drains active work and raising cap starts waiting; only future starts use latest adapter", async () => {
  await render();
  await act(async () => {
    queue.admit([file("a"), file("b"), file("c"), file("d"), file("e")]);
  });
  await render({ concurrency: 1, useLatest: true });
  await act(async () => {
    requests[0]?.resolve(result("a"));
  });
  expect(requests).toHaveLength(3);
  await render({ concurrency: 3, useLatest: true });
  expect(requests).toHaveLength(4);
  expect(requests[3]?.adapter).toBe("latest");
  expect(requests.slice(0, 3).every((item) => item.adapter === "first")).toBe(true);
});
it("retired abort-ignoring attempts cannot report or commit and retain physical cap slots until settlement", async () => {
  await render({ concurrency: 1 });
  await act(async () => {
    queue.admit([file("a")]);
  });
  const retired = requests[0];
  if (!retired) {
    throw new Error("Missing attempt");
  }
  await act(async () => {
    queue.retire();
    queue.admit([file("b")]);
    retired.progress({ loaded: 10, total: 10 });
  });
  expect(retired.signal.aborted).toBe(true);
  expect(requests).toHaveLength(1);
  expect(queue.getItems()[0]?.progress).toBeUndefined();
  await act(async () => {
    retired.resolve(result("stale"));
  });
  expect(requests.map((item) => item.name)).toStrictEqual(["a", "b"]);
  expect(read()).toStrictEqual([existing]);
});
it("single replacement keeps A, invalid C keeps B, valid C retires B before eventual success", async () => {
  await render({ multiple: false, maxFileSize: 1 });
  await act(async () => {
    queue.admit([file("b")]);
  });
  const old = requests[0];
  await act(async () => {
    expect(queue.admit([file("invalid", "application/pdf", 2)])[0]?.reason).toBe("size");
  });
  expect(old?.signal.aborted).toBe(false);
  expect(read()).toStrictEqual([existing]);
  await act(async () => {
    queue.admit([file("c")]);
  });
  expect(old?.signal.aborted).toBe(true);
  await act(async () => {
    old?.resolve(result("stale"));
    requests[1]?.reject();
  });
  expect(read()).toStrictEqual([existing]);
  expect(queue.getItems().length).toBeGreaterThan(0);
  const failed = queue.getItems()[0];
  if (!failed) {
    throw new Error("Missing failed replacement");
  }
  await act(async () => {
    queue.retry(failed.key);
  });
  await act(async () => {
    requests[2]?.resolve(result("c"));
  });
  expect(read().map((item) => item.id)).toStrictEqual(["c"]);
});
it("partial batches apply type/bytes then ordered capacity, failures reserve slots, successes do not double count", async () => {
  await render({ accept: ".pdf,image/*", maxFileSize: 2, maxFileCount: 3 });
  await act(async () => {
    const rejects = queue.admit([
      file("x.txt", "text/plain"),
      file("big.pdf", "application/pdf", 3),
      file("a.pdf"),
      file("photo", "image/png"),
      file("last.pdf"),
    ]);
    expect(rejects.map((item) => item.reason)).toStrictEqual(["type", "size", "count"]);
    expect(queue.getRejections()).toStrictEqual(rejects);
  });
  await act(async () => {
    requests[0]?.reject();
    requests[1]?.resolve(result("photo"));
  });
  expect(queue.getItems().length).toBeGreaterThan(0);
  await act(async () => {
    expect(queue.admit([file("extra.pdf")])[0]?.reason).toBe("count");
  });
  const failed = queue.getItems()[0];
  if (!failed) {
    throw new Error("Missing failure");
  }
  await act(async () => {
    queue.remove(failed.key);
    expect(queue.admit([file("extra.pdf")])).toStrictEqual([]);
  });
  // Each selection replaces the previous selection's notices.
  expect(queue.getRejections()).toStrictEqual([]);
  expect(requests).toHaveLength(3);
});
it("admitted retry survives tightened admission and zero boundaries are effective", async () => {
  await render();
  await act(async () => {
    queue.admit([file("a")]);
    requests[0]?.reject();
  });
  await render({ maxFileSize: 0, maxFileCount: 0, accept: ".png" });
  const failed = queue.getItems()[0];
  if (!failed) {
    throw new Error("Missing failure");
  }
  await act(async () => {
    queue.retry(failed.key);
  });
  expect(requests).toHaveLength(2);
  await act(async () => {
    expect(queue.admit([file("zero.png", "image/png", 0)])[0]?.reason).toBe("count");
  });
});
it("no total and no callback remain indeterminate; 100% is still temporary until result", async () => {
  await render();
  await act(async () => {
    queue.admit([file("a"), file("b")]);
  });
  expect(queue.getItems().every((item) => item.progress === undefined)).toBe(true);
  await act(async () => {
    requests[0]?.progress({ loaded: 5 });
    requests[1]?.progress({ loaded: 100, total: 100 });
  });
  expect(queue.getItems()[0]?.progress).toStrictEqual({ loaded: 5 });
  expect(queue.getItems()[1]?.state).toBe("uploading");
  expect(read()).toStrictEqual([existing]);
  expect(queue.getItems().length).toBeGreaterThan(0);
});
it("numeric/string identities are distinct; a returned existing ID becomes a notice without overwriting", async () => {
  await render();
  await act(async () => {
    queue.admit([file("a"), file("b"), file("c")]);
  });
  await act(async () => {
    requests[0]?.resolve(result(1));
    requests[1]?.resolve(result("1"));
    requests[2]?.resolve(result("old"));
  });
  expect(read().map((item) => item.id)).toStrictEqual(["old", 1, "1"]);
  expect(read()[0]).toBe(existing);
  expect(queue.getItems()).toStrictEqual([]);
  expect(
    queue.getRejections().map((item) => ({ name: item.file.name, reason: item.reason })),
  ).toStrictEqual([{ name: "c", reason: "duplicate" }]);
  await act(async () => queue.retire());
  expect(queue.getRejections()).toStrictEqual([]);
});
it("validates unknown base data without deleting malformed or duplicate canonical input", () => {
  for (const value of [
    null,
    {},
    { id: 1, url: "/x" },
    { id: NaN, originalName: "x", url: "/x" },
    { id: 1, originalName: "", url: "/x" },
    { id: 1, originalName: "x", url: "/x", size: -1 },
  ]) {
    expect(isAttachment(value)).toBe(false);
  }
  expect(isAttachment(existing)).toBe(true);
  const duplicates = [existing, existing];
  expect(getUploadValueIssue(duplicates, true)).toBe("duplicate");
  expect(getUploadValueIssue([existing, { id: 1 }, existing], true)).toBe("invalid");
  expect(getUploadValueIssue(existing, true)).toBe("invalid");
  expect(getUploadValueIssue(existing, false)).toBeUndefined();
  expect(duplicates).toStrictEqual([existing, existing]);
});
it("rejects invalid config explicitly", () => {
  for (const concurrency of [0, -1, 1.5, Infinity]) {
    expect(() =>
      createUploadQueue(
        { read: () => [], write: () => {}, notify: () => {} },
        { multiple: true, concurrency },
        originalAdapter,
      ),
    ).toThrow("Invalid upload concurrency");
  }
});

it.each([
  "https://files.example.test/a.png",
  "http://localhost:16501/files/1",
  "/files/1?download=1",
  "files/relative.pdf",
  "//cdn.example.test/x",
])("allows safe attachment navigation address %s without rewriting it", (url) => {
  const value = { ...existing, url };
  expect(isSafeFileUrl(url)).toBe(true);
  expect(isAttachment(value)).toBe(true);
  expect(value.url).toBe(url);
});
it.each([
  "javascript:alert(1)",
  "JaVaScRiPt:alert(1)",
  "data:text/html,<script>alert(1)</script>",
  "blob:https://example.test/a",
  "file:///tmp/a.pdf",
  "vbscript:msgbox(1)",
  "\n java\tscript:alert(1)",
])("rejects executable or ephemeral attachment address %s without mutating raw metadata", (url) => {
  const value = { ...existing, url };
  expect(isSafeFileUrl(url)).toBe(false);
  expect(isAttachment(value)).toBe(false);
  expect(getUploadValueIssue([value], true)).toBe("invalid");
  expect(value.url).toBe(url);
});

it("single drop batch accepts the first valid replacement and rejects later valid files by capacity", async () => {
  await render({ multiple: false });
  await act(async () => {
    const rejected = queue.admit([file("b.pdf"), file("c.pdf"), file("d.pdf")]);
    expect(rejected.map(({ file, reason }) => ({ name: file.name, reason }))).toStrictEqual([
      { name: "c.pdf", reason: "count" },
      { name: "d.pdf", reason: "count" },
    ]);
  });
  expect(requests.map((request) => request.name)).toStrictEqual(["b.pdf"]);
  expect(requests[0]?.signal.aborted).toBe(false);
  expect(queue.getItems().map((item) => item.file.name)).toStrictEqual(["b.pdf"]);
  expect(read()).toStrictEqual([existing]);
});
it("single batch skips invalid earlier files without consuming its one ordered slot", async () => {
  await render({ multiple: false, accept: ".pdf", maxFileSize: 1 });
  await act(async () => {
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
  });
  expect(requests.map((request) => request.name)).toStrictEqual(["b.pdf"]);
  expect(queue.getItems().map((item) => item.file.name)).toStrictEqual(["b.pdf"]);
});
it("single zero count rejects every new candidate and preserves the existing pending replacement", async () => {
  await render({ multiple: false, maxFileCount: 1 });
  await act(async () => {
    queue.admit([file("b.pdf")]);
  });
  const pending = requests[0];
  if (!pending) {
    throw new Error("Missing pending replacement");
  }
  await render({ multiple: false, maxFileCount: 0 });
  await act(async () => {
    expect(
      queue
        .admit([file("c.pdf"), file("d.pdf")])
        .map(({ file, reason }) => ({ name: file.name, reason })),
    ).toStrictEqual([
      { name: "c.pdf", reason: "count" },
      { name: "d.pdf", reason: "count" },
    ]);
  });
  expect(pending.signal.aborted).toBe(false);
  expect(requests).toHaveLength(1);
  expect(queue.getItems().map((item) => item.file.name)).toStrictEqual(["b.pdf"]);
  expect(read()).toStrictEqual([existing]);
});
it("a later single admission still replaces pending work, while a later invalid selection does not", async () => {
  await render({ multiple: false, maxFileSize: 1, concurrency: 1 });
  await act(async () => {
    queue.admit([file("b.pdf"), file("discarded.pdf")]);
  });
  const pending = requests[0];
  if (!pending) {
    throw new Error("Missing first replacement");
  }
  expect(pending.signal.aborted).toBe(false);
  await act(async () => {
    expect(queue.admit([file("invalid.pdf", "application/pdf", 2)])[0]?.reason).toBe("size");
  });
  expect(pending.signal.aborted).toBe(false);
  await act(async () => {
    expect(queue.admit([file("c.pdf")])).toStrictEqual([]);
  });
  expect(pending.signal.aborted).toBe(true);
  expect(
    queue.getItems().map((item) => ({ name: item.file.name, state: item.state })),
  ).toStrictEqual([{ name: "c.pdf", state: "queued" }]);
  expect(requests.map((request) => request.name)).toStrictEqual(["b.pdf"]);
  await act(async () => {
    pending.resolve(result("late-b"));
  });
  expect(requests.map((request) => request.name)).toStrictEqual(["b.pdf", "c.pdf"]);
  expect(read()).toStrictEqual([existing]);
  await act(async () => {
    requests[1]?.resolve(result("c"));
  });
  expect(read().map((item) => item.id)).toStrictEqual(["c"]);
});
