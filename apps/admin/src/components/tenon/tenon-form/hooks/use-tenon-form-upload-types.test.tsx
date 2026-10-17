import { useForm } from "@tanstack/react-form";
import { expect, it } from "vite-plus/test";
import { z } from "zod";

import type { TenonFormUploadAttachment as UploadAttachment } from "../types/tenon-form-upload.types.ts";
import { useTenonFormFields } from "./use-tenon-form-fields.tsx";
type ContractFile = UploadAttachment & {
  checksum: string;
  scope: "invoice";
  nested: { kept: boolean };
};
type ImageFile = UploadAttachment & { scope: "image"; width: number };
type Model = {
  single: ContractFile | null;
  required: ContractFile;
  optional?: ContractFile;
  multiple: ContractFile[];
  readonlyMany: readonly ContractFile[] | undefined;
  nested: { document: ContractFile | null; optionalMany?: ContractFile[] };
  tuple: [ContractFile];
  text: string;
  invalid: { id: number };
  unknownValue: unknown;
  incompatibleArrays: ContractFile[] | ImageFile[];
  otherFile: ImageFile | null;
  noValue: null;
  left: ContractFile | null;
  right: ContractFile | null;
};
const attachment: ContractFile = {
  id: 1,
  originalName: "invoice.pdf",
  url: "/invoice.pdf",
  checksum: "digest",
  scope: "invoice",
  nested: { kept: true },
};
const defaults: Model = {
  single: null,
  required: attachment,
  multiple: [],
  readonlyMany: undefined,
  nested: { document: null },
  tuple: [attachment],
  text: "",
  invalid: { id: 1 },
  unknownValue: {},
  incompatibleArrays: [],
  otherFile: null,
  noValue: null,
  left: null,
  right: null,
};
const fileSchema = z.object({
  id: z.union([z.string(), z.number()]),
  originalName: z.string(),
  url: z.string(),
  extra: z.boolean(),
});
const schema = z.object({
  file: fileSchema.nullable(),
  list: z.array(fileSchema),
  note: z.string(),
});
const schemaDefaults: z.infer<typeof schema> = { file: null, list: [], note: "" };
// Incomplete network results are rejected by the public adapter type.
const uploadIncomplete = async () => ({ id: "x", originalName: "x", url: "/x" });
const uploadMissingOriginal = async () => ({ id: 1, url: "/x", extra: true });
// Complete model inference preserves attachments, metadata and native callbacks.
export function Consumer({
  dynamicName,
  mixedName,
  sameName,
}: {
  dynamicName: "single" | "required";
  mixedName: "single" | "otherFile";
  sameName: "left" | "right";
}) {
  const inline = useForm({
    defaultValues: {
      file: { id: "inline", originalName: "inline.pdf", url: "/inline", extra: 42 },
      note: "",
      active: true,
    },
  });
  const named = useForm({ defaultValues: defaults });
  const derived = useForm({ defaultValues: schemaDefaults, validators: { onSubmit: schema } });
  const {
    TenonFormUpload: InlineUpload,
    TenonFormInput,
    TenonFormSwitch,
  } = useTenonFormFields(inline);
  const {
    TenonFormUpload: Upload,
    TenonFormSelect,
    TenonFormRadioGroup,
  } = useTenonFormFields(named);
  const { TenonFormUpload: SchemaUpload } = useTenonFormFields(derived);
  return (
    <>
      <InlineUpload
        name="file"
        label="Inline"
        upload={async (file, { signal, onProgress }) => {
          const input: File = file;
          const abort: AbortSignal = signal;
          onProgress({ loaded: 4 });
          onProgress({ loaded: 5, total: 10 });
          void input;
          void abort;
          return { id: "uploaded", originalName: file.name, url: "/result", extra: 43 };
        }}
        renderReadOnly={({ value, name }) => {
          const numeric: number = value.extra;
          const path: "file" = name;
          return `${path}:${numeric}`;
        }}
      />
      <Upload
        name="single"
        label="Single"
        allowClear
        upload={async () => attachment}
        validators={{
          onChange: ({ value, fieldApi }) => {
            const exact: ContractFile | null = value;
            const nested: boolean | undefined = fieldApi.state.value?.nested.kept;
            return exact?.checksum === "blocked" || nested === false ? "Business" : undefined;
          },
        }}
        listeners={{
          onChange: ({ value }) => {
            const exact: ContractFile | null = value;
            void exact;
          },
        }}
      />
      <Upload
        name="multiple"
        label="Many"
        multiple
        upload={async () => attachment}
        allowClear
        renderReadOnly={({ value }) => {
          const exact: ContractFile[] = value;
          return exact.length;
        }}
      />
      <Upload
        name="readonlyMany"
        label="Readonly many"
        multiple
        upload={async () => attachment}
        allowClear
      />
      <Upload name="nested.document" label="Nested" upload={async () => attachment} allowClear />
      <Upload
        name="nested.optionalMany"
        label="Nested absent"
        multiple
        upload={async () => attachment}
      />
      <Upload name="optional" label="Optional" upload={async () => attachment} allowClear={false} />
      <Upload
        name={sameName}
        label="Compatible name union"
        upload={async () => attachment}
        allowClear
      />
      <SchemaUpload
        name="file"
        label="Schema"
        allowClear
        upload={async () => ({ id: 0, originalName: "x", url: "/x", extra: true })}
      />
      <SchemaUpload
        name="list"
        label="Schema many"
        multiple
        upload={async () => ({ id: 0, originalName: "x", url: "/x", extra: true })}
      />
      <TenonFormInput name="note" label="Sibling" />
      <TenonFormSwitch name="active" label="Sibling" />
      <TenonFormSelect name="text" label="Existing" options={[{ value: "a", label: "A" }]} />
      <TenonFormRadioGroup
        name="text"
        label="Existing radio"
        options={[{ value: "b", label: "B" }]}
      />

      <Upload name="required" label="Required" upload={async () => attachment} />
      <Upload name={dynamicName} label="Dynamic nonnullable" upload={async () => attachment} />
      {/* @ts-expect-error single removal opts in through allowClear, not a separate prop */}
      <Upload name="single" label="Bad removal" removable upload={async () => attachment} />
      {/* @ts-expect-error incompatible array unions cannot receive arbitrary uploads */}
      <Upload name="incompatibleArrays" label="Bad" multiple />
      {/* @ts-expect-error unknown name */}
      <Upload name="missing" label="Bad" />
      {/* @ts-expect-error scalar text is not attachment */}
      <Upload name="text" label="Bad" />
      {/* @ts-expect-error invalid object base */}
      <Upload name="invalid" label="Bad" />
      {/* @ts-expect-error unknown is not attachment */}
      <Upload name="unknownValue" label="Bad" />
      {/* @ts-expect-error absence-only field */}
      <Upload name="noValue" label="Bad" />
      {/* @ts-expect-error fixed-length tuple cannot receive empty clear or append */}
      <Upload name="tuple" label="Bad" multiple />
      {/* @ts-expect-error scalar field rejects multiple */}
      <Upload name="single" label="Bad" multiple />
      {/* @ts-expect-error array requires multiple */}
      <Upload name="multiple" label="Bad" />
      {/* @ts-expect-error nonnullable single cannot clear */}
      <Upload name="required" label="Bad" allowClear />
      {/* @ts-expect-error optional-only single cannot write null */}
      <Upload name="optional" label="Bad" allowClear />
      {/* @ts-expect-error union name includes nonnullable path */}
      <Upload name={dynamicName} label="Bad" allowClear />
      {/* @ts-expect-error complete extension contract required */}
      <Upload name="single" label="Bad" upload={uploadIncomplete} />
      {/* @ts-expect-error originalName is required */}
      <SchemaUpload name="file" label="Bad" upload={uploadMissingOriginal} />
      {/* @ts-expect-error adapter must return one item, not array */}
      <Upload name="multiple" label="Bad" multiple upload={async () => [attachment]} />
      {/* @ts-expect-error adapter must be async */}
      <Upload name="single" label="Bad" upload={() => attachment} />
      {/* @ts-expect-error callback must be writable for every possible field */}
      <Upload name={mixedName} label="Bad" upload={async () => attachment} />
      {/* @ts-expect-error no native value override */}
      <Upload name="single" label="Bad" value={attachment} />
      <Upload
        name="single"
        label="Bad"
        validators={{
          onChange: ({ value }) => {
            // @ts-expect-error exact validator input
            const wrong: string = value;
            return wrong;
          },
        }}
      />
      <Upload
        name="single"
        label="Bad"
        upload={async (_file, { onProgress }) => {
          // @ts-expect-error progress is byte-shaped
          onProgress({ percent: 50 });
          return attachment;
        }}
      />
    </>
  );
}

it("retains source consumers for full-model Upload typing", () => {
  expect(Consumer).toBeTypeOf("function");
});
