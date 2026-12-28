"use client";

import { useEffect, useRef, type KeyboardEvent } from "react";

const FOCUSABLE = "a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex='-1'])";

function focusableElements(root: HTMLElement): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(el =>
    el.tabIndex >= 0 && !el.closest("[inert]") && el.getClientRects().length > 0
  );
}

/**
 * Gives a rendered dialog a single keyboard focus boundary, focuses an intended
 * control when opened, and restores the opening control when closed. It is not
 * authorization; existing server checks remain mandatory.
 */
export function useModalFocus({
  open,
  onClose,
  busy = false,
  initialFocusSelector,
}: {
  open: boolean;
  onClose: () => void;
  busy?: boolean;
  initialFocusSelector?: string;
}) {
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const focusInside = () => {
      const root = dialogRef.current;
      if (!root) return;
      const preferred = initialFocusSelector ? root.querySelector<HTMLElement>(initialFocusSelector) : null;
      const target = preferred && !preferred.matches(":disabled") ? preferred : focusableElements(root)[0] ?? root;
      target.focus();
    };
    const frame = requestAnimationFrame(focusInside);
    const guardFocus = (event: FocusEvent) => {
      const root = dialogRef.current;
      if (root && event.target instanceof Node && !root.contains(event.target)) focusInside();
    };
    document.addEventListener("focusin", guardFocus);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("focusin", guardFocus);
      if (opener?.isConnected) opener.focus();
    };
  }, [open, initialFocusSelector]);

  const onDialogKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      if (!busy) onClose();
      return;
    }
    if (event.key !== "Tab" || !dialogRef.current) return;
    const root = dialogRef.current;
    const elements = focusableElements(root);
    if (!elements.length) {
      event.preventDefault();
      root.focus();
      return;
    }
    const first = elements[0], last = elements[elements.length - 1];
    if (event.shiftKey && (document.activeElement === first || !root.contains(document.activeElement))) {
      event.preventDefault(); last.focus();
    } else if (!event.shiftKey && (document.activeElement === last || !root.contains(document.activeElement))) {
      event.preventDefault(); first.focus();
    }
  };

  return { dialogRef, onDialogKeyDown };
}
