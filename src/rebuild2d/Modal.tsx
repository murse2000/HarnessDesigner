import { useEffect, useRef, type FormEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";

type ModalProps = {
  label: string;
  onClose: () => void;
  className: string;
  children: ReactNode;
  as?: "section" | "form";
  onSubmit?: (event: FormEvent<HTMLFormElement>) => void;
  backdropClassName?: string;
  closeOnBackdrop?: boolean;
};

type ModalStackEntry = {
  id: symbol;
  dialog: HTMLElement;
};

const modalStack: ModalStackEntry[] = [];

const FOCUSABLE_SELECTOR = [
  "a[href]",
  "button:not([disabled])",
  "input:not([disabled]):not([type=hidden])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  "[tabindex]:not([tabindex='-1'])",
].join(",");

function isTopModal(id: symbol): boolean {
  return modalStack.at(-1)?.id === id;
}

export function Modal({
  label,
  onClose,
  className,
  children,
  as = "section",
  onSubmit,
  backdropClassName,
  closeOnBackdrop = true,
}: ModalProps) {
  const dialogRef = useRef<HTMLElement | null>(null);
  const modalIdRef = useRef<symbol>(Symbol("modal"));
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const modalId = modalIdRef.current;
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const root = document.getElementById("root");
    const previousInert = root?.inert ?? false;
    const previousAriaHidden = root?.getAttribute("aria-hidden") ?? null;
    if (root) {
      root.inert = true;
      root.setAttribute("aria-hidden", "true");
    }
    const previousTop = modalStack.at(-1);
    if (previousTop) {
      previousTop.dialog.inert = true;
      previousTop.dialog.setAttribute("aria-hidden", "true");
      previousTop.dialog.setAttribute("inert", "");
    }
    modalStack.push({ id: modalId, dialog });

    const focusable = () => Array.from(dialog.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR))
      .filter((element) => element.getAttribute("aria-hidden") !== "true" && !element.hidden && !element.closest("[inert]") && element.tabIndex >= 0);
    const initial = dialog.querySelector<HTMLElement>("[autofocus]") ?? focusable()[0] ?? dialog;
    initial.focus({ preventScroll: true });

    const handleKeyDown = (event: KeyboardEvent) => {
      if (!isTopModal(modalId)) return;
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        event.stopImmediatePropagation();
        onCloseRef.current();
        return;
      }
      if (event.key !== "Tab") return;
      const items = focusable();
      if (items.length === 0) {
        event.preventDefault();
        dialog.focus({ preventScroll: true });
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      if (event.shiftKey) {
        if (active === first || !(active instanceof Node) || !dialog.contains(active)) {
          event.preventDefault();
          last.focus({ preventScroll: true });
        }
      } else if (active === last || !(active instanceof Node) || !dialog.contains(active)) {
        event.preventDefault();
        first.focus({ preventScroll: true });
      }
    };
    document.addEventListener("keydown", handleKeyDown, true);

    return () => {
      document.removeEventListener("keydown", handleKeyDown, true);
      const entryIndex = modalStack.findIndex((entry) => entry.id === modalId);
      if (entryIndex >= 0) modalStack.splice(entryIndex, 1);
      if (previousTop) {
        previousTop.dialog.inert = false;
        previousTop.dialog.removeAttribute("inert");
        if (previousTop.dialog.getAttribute("aria-hidden") === "true") previousTop.dialog.removeAttribute("aria-hidden");
      }
      if (root) {
        root.inert = previousInert;
        if (previousAriaHidden === null) root.removeAttribute("aria-hidden");
        else root.setAttribute("aria-hidden", previousAriaHidden);
      }
      if (previousFocus?.isConnected) previousFocus.focus({ preventScroll: true });
    };
  }, []);

  const content = as === "form"
    ? <form ref={(element) => { dialogRef.current = element; }} className={className} role="dialog" aria-modal="true" aria-label={label} tabIndex={-1} onSubmit={onSubmit}>{children}</form>
    : <section ref={(element) => { dialogRef.current = element; }} className={className} role="dialog" aria-modal="true" aria-label={label} tabIndex={-1}>{children}</section>;

  return createPortal(
    <div
      className={`hd2-dialog-backdrop${backdropClassName ? ` ${backdropClassName}` : ""}`}
      onPointerDown={(event) => {
        if (!closeOnBackdrop || event.target !== event.currentTarget || !isTopModal(modalIdRef.current)) return;
        onCloseRef.current();
      }}
    >
      {content}
    </div>,
    document.body,
  );
}
