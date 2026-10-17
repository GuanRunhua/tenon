import { useForm } from "@tanstack/react-form";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { TenonFormConfigProvider } from "#/components/tenon/tenon-form/components/tenon-form-config-provider/tenon-form-config-provider.tsx";
import type { TenonFormConfig } from "#/components/tenon/tenon-form/hooks/use-tenon-form-config.ts";
import { useTenonFormFields } from "#/components/tenon/tenon-form/hooks/use-tenon-form-fields.tsx";
import { TenonForm } from "#/components/tenon/tenon-form/tenon-form.tsx";
import type {
  TenonFormUploadAdapter,
  TenonFormUploadAttachment,
} from "#/components/tenon/tenon-form/types/tenon-form-upload.types.ts";
import { Button } from "#/components/ui/button.tsx";
import { FieldGroup } from "#/components/ui/field.tsx";
import { FormStateInspector } from "#/routes/_app/demo/-components/form-state-inspector/form-state-inspector.tsx";

type Attachment = TenonFormUploadAttachment & { source: "simulation" };
type Model = {
  files: Attachment[];
  replacement: Attachment | null;
  required: Attachment;
  optional?: Attachment | null;
  readOnly: Attachment[];
  disabled: Attachment[];
};
const DOCUMENT: Attachment = {
  id: "demo-document",
  originalName: "supplier-agreement-final-signed.pdf",
  name: "Signed supplier agreement",
  url: "/demo-upload/sample-document.pdf",
  size: 248000,
  mimeType: "application/pdf",
  source: "simulation",
};
const IMAGE: Attachment = {
  id: "demo-image",
  originalName: "Colour bars sample.png",
  url: "/demo-upload/sample-image.png",
  size: 12000,
  mimeType: "image/png",
  source: "simulation",
};
const DEFAULTS: Model = {
  files: [DOCUMENT, IMAGE],
  replacement: DOCUMENT,
  required: DOCUMENT,
  readOnly: [IMAGE],
  disabled: [DOCUMENT],
};

// A local, explicitly simulated adapter never stores or sends the selected file's bytes.
export function UploadDemo({ config }: { config: TenonFormConfig }) {
  const { t } = useTranslation(["demo"]);
  const attempts = useRef(new WeakMap<File, number>());
  const [payload, setPayload] = useState<Model | null>(null);
  const [isSuccessful, setIsSuccessful] = useState(false);
  const form = useForm({
    defaultValues: DEFAULTS,
    onSubmit: ({ value }) => {
      setPayload(value);
      setIsSuccessful(true);
    },
  });
  const { TenonFormUpload } = useTenonFormFields(form);
  const upload: TenonFormUploadAdapter<Attachment> = (file, { signal, onProgress }) =>
    new Promise((resolve, reject) => {
      const attempt = (attempts.current.get(file) ?? 0) + 1;
      attempts.current.set(file, attempt);
      let loaded = 0;
      // The simulated request has a known fixed payload size, independent from File.size.
      const interval = setInterval(() => {
        loaded += 2048;
        if (!file.name.toLowerCase().includes("unknown")) {
          onProgress({ loaded, total: 8192 });
        }
      }, 500);
      const finish = setTimeout(() => {
        clearInterval(interval);
        signal.removeEventListener("abort", abort);
        if (file.name.toLowerCase().includes("fail") && attempt === 1) {
          reject(new Error("Simulated connection loss"));
          return;
        }
        resolve({
          id: crypto.randomUUID(),
          originalName: file.name,
          url: file.type.startsWith("image/") ? IMAGE.url : DOCUMENT.url,
          size: file.size,
          mimeType: file.type,
          source: "simulation",
        });
      }, 2200);
      // Abort rejects only this simulated invocation; the queue owns retirement and stale-response protection.
      function abort() {
        clearInterval(interval);
        clearTimeout(finish);
        reject(new DOMException("Cancelled", "AbortError"));
      }
      signal.addEventListener("abort", abort, { once: true });
      if (signal.aborted) {
        abort();
      }
    });
  return (
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <section
        className="min-w-0 rounded-xl border bg-card p-5 sm:p-6"
        aria-labelledby="demo-upload-title"
      >
        <h2 id="demo-upload-title" className="text-lg font-semibold">
          {t("formDemo.uploadFields.form")}
        </h2>
        <p className="mt-1 mb-5 text-sm text-muted-foreground">
          {t("formDemo.uploadFields.simulation")}
        </p>
        <TenonFormConfigProvider layout="vertical">
          <TenonForm form={form} {...config} onSubmitCapture={() => setIsSuccessful(false)}>
            <FieldGroup>
              <TenonFormUpload
                name="files"
                label={t("formDemo.uploadFields.files")}
                multiple
                allowClear
                upload={upload}
                description={t("formDemo.uploadFields.description")}
              />
              <TenonFormUpload
                name="replacement"
                label={t("formDemo.uploadFields.replacement")}
                upload={upload}
                description={t("formDemo.uploadFields.replacementDescription")}
              />
              <TenonFormUpload
                name="required"
                label={t("formDemo.uploadFields.required")}
                upload={upload}
                description={t("formDemo.uploadFields.requiredDescription")}
              />
              <TenonFormUpload
                name="optional"
                label={t("formDemo.uploadFields.optional")}
                allowClear
                upload={upload}
                description={t("formDemo.uploadFields.optionalDescription")}
              />
              <TenonFormUpload
                name="readOnly"
                label={t("formDemo.uploadFields.readOnly")}
                multiple
                readOnly
              />
              <TenonFormUpload
                name="disabled"
                label={t("formDemo.uploadFields.disabled")}
                multiple
                disabled
              />
            </FieldGroup>
            <div className="mt-6 flex flex-wrap items-center gap-2">
              <Button type="submit" data-form-action="" disabled={config.disabled}>
                {t("formDemo.submit")}
              </Button>
              <Button
                type="reset"
                data-form-action=""
                variant="outline"
                onClick={() => {
                  setPayload(null);
                  setIsSuccessful(false);
                }}
              >
                {t("formDemo.reset")}
              </Button>
              {isSuccessful && (
                <span role="status" className="text-sm text-success">
                  {t("formDemo.uploadFields.saved")}
                </span>
              )}
            </div>
          </TenonForm>
        </TenonFormConfigProvider>
      </section>
      <form.Subscribe selector={(state) => state.values}>
        {(values) => (
          <FormStateInspector
            description={t("formDemo.uploadFields.model")}
            model={values}
            payload={payload}
          />
        )}
      </form.Subscribe>
    </div>
  );
}
