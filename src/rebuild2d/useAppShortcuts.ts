import { useEffect, useRef } from "react";

type ShortcutHandlers = {
  onSave: () => void;
  onOpen: () => void;
  onNew: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onCopy: () => void;
  onSelectAll: () => void;
  onSettings: () => void;
  onRotate: () => void;
  onDelete: () => void;
  canRotate: () => boolean;
};

function isEditingElement(target: EventTarget | null) {
  return target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement;
}

export function useAppShortcuts(handlers: ShortcutHandlers) {
  const handlersRef = useRef(handlers);
  handlersRef.current = handlers;

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (isEditingElement(event.target)) return;
      const current = handlersRef.current;
      const command = event.metaKey || event.ctrlKey;
      const key = event.key.toLowerCase();
      if (command && key === "s") {
        event.preventDefault();
        current.onSave();
      } else if (command && key === "o") {
        event.preventDefault();
        current.onOpen();
      } else if (command && key === "n") {
        event.preventDefault();
        current.onNew();
      } else if (command && key === "z" && !event.shiftKey) {
        event.preventDefault();
        current.onUndo();
      } else if ((command && key === "y") || (command && event.shiftKey && key === "z")) {
        event.preventDefault();
        current.onRedo();
      } else if (command && key === "c") {
        event.preventDefault();
        current.onCopy();
      } else if (command && key === "a") {
        event.preventDefault();
        current.onSelectAll();
      } else if (command && event.key === ",") {
        event.preventDefault();
        current.onSettings();
      } else if (!command && key === "r" && current.canRotate()) {
        event.preventDefault();
        current.onRotate();
      } else if (event.key === "Delete" || event.key === "Backspace") {
        event.preventDefault();
        current.onDelete();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);
}
