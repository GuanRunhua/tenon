import { expect, it } from "vite-plus/test";

import type { TenonFormUploadAttachment as UploadAttachment } from "../../../types/tenon-form-upload.types.ts";
import {
  createUploadQueue,
  getUploadValueIssue,
  isAttachment,
  isSafeFileUrl,
} from "./upload-queue.util.ts";

const existing: UploadAttachment = { id: "old", originalName: "old.pdf", url: "/old" };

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
        () => new Promise<UploadAttachment>(() => {}),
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
