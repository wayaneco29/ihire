"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Alert, Modal } from "antd";
import { Button } from "./Button";

type Props = {
  enabled: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  onConfirm: () => Promise<void>;
  onPrompt?: () => void;
};

/** Guards same-tab links while mounted; browser exits use the native warning. */
export function NavigationConfirmation({
  enabled, title, description, confirmLabel, onConfirm, onPrompt,
}: Props) {
  const router = useRouter();
  const [destination, setDestination] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const bypass = useRef(false);
  const inFlight = useRef(false);
  const pendingDestination = useRef<string | null>(null);

  useEffect(() => {
    if (!enabled) return;

    function handleClick(event: MouseEvent) {
      if (bypass.current || event.defaultPrevented || event.button !== 0 ||
        event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      const anchor = event.target instanceof Element
        ? event.target.closest<HTMLAnchorElement>("a[href]") : null;
      if (!anchor || anchor.hasAttribute("download") ||
        (anchor.target && anchor.target !== "_self")) return;
      const url = new URL(anchor.href, window.location.href);
      if (!['http:', 'https:'].includes(url.protocol)) return;
      if (url.origin === window.location.origin &&
        url.pathname === window.location.pathname &&
        url.search === window.location.search) return;

      // Capture before Next Link or other link handlers can start navigation.
      event.preventDefault();
      event.stopPropagation();
      if (pendingDestination.current) return;
      pendingDestination.current = url.href;
      setDestination(url.href);
      setError(null);
      onPrompt?.();
    }

    function handleBeforeUnload(event: BeforeUnloadEvent) {
      if (bypass.current) return;
      event.preventDefault();
      event.returnValue = "";
    }

    document.addEventListener("click", handleClick, true);
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => {
      document.removeEventListener("click", handleClick, true);
      window.removeEventListener("beforeunload", handleBeforeUnload);
    };
  }, [enabled, onPrompt]);

  function cancel() {
    if (inFlight.current) return;
    pendingDestination.current = null;
    setDestination(null);
    setError(null);
  }

  async function confirm() {
    if (!destination || inFlight.current) return;
    inFlight.current = true;
    setSubmitting(true);
    setError(null);
    try {
      await onConfirm();
      bypass.current = true;
      const url = new URL(destination);
      if (url.origin === window.location.origin) {
        router.push(`${url.pathname}${url.search}${url.hash}`);
      } else {
        window.location.assign(url.href);
      }
      pendingDestination.current = null;
      setDestination(null);
    } catch (cause) {
      bypass.current = false;
      setError(cause instanceof Error ? cause.message : "Submission failed. Please try again.");
    } finally {
      inFlight.current = false;
      setSubmitting(false);
    }
  }

  return (
    <Modal
      open={destination !== null}
      title={title}
      centered
      closable={!submitting}
      keyboard={!submitting}
      maskClosable={false}
      onCancel={cancel}
      footer={
        <div className="flex flex-wrap justify-end gap-3">
          <Button disabled={submitting} onClick={cancel} variant="ghost">Keep editing</Button>
          <Button loading={submitting} onClick={() => void confirm()}>
            {submitting ? "Submitting…" : confirmLabel}
          </Button>
        </div>
      }
    >
      <p className="text-sm leading-6 text-ink">{description}</p>
      {error && <Alert className="mt-3" type="error" showIcon message={error} />}
    </Modal>
  );
}
