import { fireEvent, render, screen } from "@testing-library/react";
import React from "react";
import { describe, expect, it, vi } from "vitest";
import { Modal } from "./Modal";

describe("Modal", () => {
  it("exposes dialog semantics, traps focus, closes on Escape, and restores focus", () => {
    const onClose = vi.fn();
    const root = document.createElement("div");
    root.id = "root";
    document.body.appendChild(root);
    const trigger = document.createElement("button");
    trigger.textContent = "open";
    root.appendChild(trigger);
    trigger.focus();

    const view = render(<Modal label="Test dialog" className="hd2-dialog" onClose={onClose}>
      <button type="button">First</button>
      <button type="button">Last</button>
    </Modal>);

    const dialog = screen.getByRole("dialog", { name: "Test dialog" });
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(document.getElementById("root")).toHaveAttribute("aria-hidden", "true");
    const first = screen.getByRole("button", { name: "First" });
    const last = screen.getByRole("button", { name: "Last" });
    expect(first).toHaveFocus();

    last.focus();
    fireEvent.keyDown(document, { key: "Tab" });
    expect(first).toHaveFocus();
    first.focus();
    fireEvent.keyDown(document, { key: "Tab", shiftKey: true });
    expect(last).toHaveFocus();

    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);

    view.unmount();
    expect(trigger).toHaveFocus();
    expect(document.getElementById("root")).not.toHaveAttribute("aria-hidden");
    root.remove();
  });

  it("routes Escape and Tab only to the topmost nested modal", () => {
    const closeOuter = vi.fn();
    const closeInner = vi.fn();
    function Nested() {
      const [innerOpen, setInnerOpen] = React.useState(false);
      return <>
        <Modal label="Outer" className="hd2-dialog" onClose={closeOuter}>
          <button type="button" onClick={() => setInnerOpen(true)}>Open inner</button>
          {innerOpen && <Modal label="Inner" className="hd2-dialog" onClose={() => { closeInner(); setInnerOpen(false); }}>
            <button type="button">Inner first</button>
            <button type="button">Inner last</button>
          </Modal>}
        </Modal>
      </>;
    }
    const root = document.createElement("div");
    root.id = "root";
    document.body.appendChild(root);
    const view = render(<Nested />, { container: root });
    fireEvent.click(screen.getByRole("button", { name: "Open inner" }));

    const outer = document.querySelector<HTMLElement>('[role="dialog"][aria-label="Outer"]')!;
    expect(outer).toHaveAttribute("inert");
    expect(screen.getByRole("button", { name: "Inner first" })).toHaveFocus();

    screen.getByRole("button", { name: "Inner last" }).focus();
    fireEvent.keyDown(document, { key: "Tab" });
    expect(screen.getByRole("button", { name: "Inner first" })).toHaveFocus();

    fireEvent.keyDown(document, { key: "Escape" });
    expect(closeInner).toHaveBeenCalledOnce();
    expect(closeOuter).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog", { name: "Inner" })).not.toBeInTheDocument();
    expect(outer).not.toHaveAttribute("inert");
    expect(outer).not.toHaveAttribute("aria-hidden");

    fireEvent.keyDown(document, { key: "Escape" });
    expect(closeOuter).toHaveBeenCalledOnce();
    view.unmount();
    root.remove();
  });
});
