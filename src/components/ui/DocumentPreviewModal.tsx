"use client";

import Image from "next/image";
import { useEffect, useState, type ReactNode } from "react";
import { Modal } from "antd";
import { Button } from "./Button";

type PreviewResult = {
  success: boolean;
  message: string;
  signedUrl?: string;
  contentType?: string;
};

// Mount with a document-specific key so each document gets a fresh preview.
export function DocumentPreviewModal({
  documentId,
  title,
  loadPreview,
  onClose,
  children,
  reviewLayout = false,
}: {
  documentId: string;
  title: ReactNode;
  loadPreview: (input: { documentId: string }) => Promise<PreviewResult>;
  onClose: () => void;
  children?: ReactNode;
  reviewLayout?: boolean;
}) {
  const [result, setResult] = useState<PreviewResult | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    loadPreview({ documentId }).then(
      (preview) => { if (!cancelled) setResult(preview); },
      () => {
        if (!cancelled) setResult({ success: false, message: "The preview could not be loaded. Please try again." });
      },
    );
    return () => { cancelled = true; };
  }, [documentId, loadPreview, attempt]);

  const previewUrl = result?.success ? result.signedUrl : null;
  return (
    <Modal centered destroyOnHidden footer={<Button onClick={onClose} variant="bordered">Close document</Button>} onCancel={onClose} open title={title} width={reviewLayout ? 1440 : 960}>
      <div className={reviewLayout
        ? "grid max-h-[75dvh] grid-cols-1 gap-4 overflow-y-auto lg:grid-cols-[minmax(0,1fr)_minmax(360px,420px)] lg:overflow-hidden"
        : "max-h-[78dvh] overflow-y-auto"}>
        <div className={reviewLayout
          ? "min-w-0 rounded-lg bg-panel-muted p-3 lg:max-h-[75dvh] lg:overflow-y-auto"
          : "bg-panel-muted p-3 sm:p-5"}>
          {previewUrl ? (
            <>
              {result?.contentType?.startsWith("image/") ? (
                <Image
                  alt="Document preview"
                  className={reviewLayout
                    ? "mx-auto h-auto w-full max-w-full rounded-sm object-contain"
                    : "mx-auto h-auto max-h-[55dvh] w-auto max-w-full rounded-sm object-contain"}
                  height={1600} width={1600} unoptimized src={previewUrl}
                />
              ) : result?.contentType === "application/pdf" ? (
                <iframe
                  className={reviewLayout
                    ? "h-[55dvh] min-h-64 w-full rounded-lg border border-line bg-panel lg:h-[calc(75dvh-5rem)]"
                    : "h-[55dvh] min-h-64 w-full rounded-lg border border-line bg-panel"}
                  referrerPolicy="no-referrer" src={previewUrl} title="Document preview"
                />
              ) : (
                <p className="p-5 text-center text-sm text-muted">Preview is not available for this file type. Download the file to view it.</p>
              )}
              <a
                className="mt-3 inline-flex min-h-11 items-center rounded-sm px-3 text-sm font-semibold text-primary hover:bg-primary-light"
                download href={previewUrl} target="_blank" rel="noopener noreferrer"
              >
                Download document
              </a>
            </>
          ) : (
            <div className="grid min-h-64 place-content-center gap-3 rounded-sm border border-dashed border-line-strong bg-panel px-5 text-center">
              <p className="text-sm text-muted" role="status">
                {result?.message ?? "Loading secure document preview…"}
              </p>
              {result && (
                <Button variant="bordered" onClick={() => { setResult(null); setAttempt((value) => value + 1); }}>
                  Retry preview
                </Button>
              )}
            </div>
          )}
        </div>
        {previewUrl && children && <div
          aria-label={reviewLayout ? "Document review form" : undefined}
          role={reviewLayout ? "region" : undefined}
          tabIndex={reviewLayout ? 0 : undefined}
          className={reviewLayout
            ? "min-w-0 rounded-lg focus-visible:outline-2 focus-visible:outline-primary lg:max-h-[75dvh] lg:overflow-y-auto lg:overscroll-contain"
            : "mt-4"}
        >{children}</div>}
      </div>
    </Modal>
  );
}
