import { useState } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { Dialog } from "~/components/ui/Dialog";

// Vitest does not run with `globals`, so wire Testing Library's cleanup
// explicitly — otherwise renders accumulate across tests in the same file.
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/**
 * Dialog focus contract (docs/design.md §3.4/§6): labelled, focus moves in
 * on open, Esc closes, Tab cycles inside, focus returns to the trigger.
 * The hand-rolled trap exists precisely so this contract is testable
 * (happy-dom has no native <dialog> top layer).
 */
describe("Dialog", () => {
  it("renders nothing while closed", () => {
    render(<Dialog open={false} onClose={() => undefined} title="End conversation" />);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("is labelled by its visible title and modal", () => {
    render(<Dialog open onClose={() => undefined} title="End conversation" />);
    const dialog = screen.getByRole("dialog");
    expect(dialog.getAttribute("aria-modal")).toBe("true");
    const labelledBy = dialog.getAttribute("aria-labelledby");
    expect(labelledBy).toBeTruthy();
    expect(document.getElementById(labelledBy ?? "")?.textContent).toBe("End conversation");
  });

  it("moves focus to the first focusable element on open and restores it on close", () => {
    function Harness() {
      const [open, setOpen] = useState(false);
      return (
        <>
          <button type="button" onClick={() => setOpen(true)}>
            Open
          </button>
          <Dialog open={open} onClose={() => setOpen(false)} title="End conversation">
            <p>Are you sure?</p>
            <button type="button" onClick={() => setOpen(false)}>
              Keep
            </button>
            <button type="button">End</button>
          </Dialog>
        </>
      );
    }
    render(<Harness />);
    const trigger = screen.getByRole("button", { name: "Open" });
    trigger.focus();
    fireEvent.click(trigger);

    const dialog = screen.getByRole("dialog");
    // Focus lands on the dialog's first focusable element (the body copy is
    // not focusable; the first button in DOM order wins).
    expect(dialog.contains(document.activeElement)).toBe(true);
    expect(document.activeElement?.textContent).toBe("Keep");

    fireEvent.keyDown(dialog, { key: "Escape" });
    // Restored to the element that had focus before opening.
    expect(document.activeElement).toBe(trigger);
  });

  it("closes on Escape", () => {
    const onClose = vi.fn();
    render(<Dialog open onClose={onClose} title="End conversation" />);
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("cycles Tab within the dialog (wraps at both ends)", () => {
    render(
      <Dialog open onClose={() => undefined} title="End conversation">
        <button type="button">First</button>
        <button type="button">Last</button>
      </Dialog>,
    );
    const dialog = screen.getByRole("dialog");
    const [first, last] = Array.from(dialog.querySelectorAll("button"));

    // Focus the last control and Tab forward — must wrap to the first.
    (last as HTMLButtonElement).focus();
    fireEvent.keyDown(dialog, { key: "Tab" });
    expect(document.activeElement).toBe(first);

    // Focus the first control and Shift+Tab — must wrap to the last.
    (first as HTMLButtonElement).focus();
    fireEvent.keyDown(dialog, { key: "Tab", shiftKey: true });
    expect(document.activeElement).toBe(last);
  });

  it("falls back to the dialog container when it has no focusable children", () => {
    render(<Dialog open onClose={() => undefined} title="Note" />);
    const dialog = screen.getByRole("dialog");
    expect(dialog.contains(document.activeElement)).toBe(true);
    // Tab inside an empty dialog must not escape (nothing to cycle to).
    fireEvent.keyDown(dialog, { key: "Tab" });
    expect(dialog.contains(document.activeElement)).toBe(true);
  });
});