import { useCallback, useEffect, useId, useRef, type ReactNode } from "react";

/**
 * Dialog (docs/design.md §3.4): a focus-trapped, labelled modal for
 * confirmations (destructive actions require one — spec/HANDOFF §3).
 *
 * - `role="dialog"` + `aria-modal="true"` + `aria-labelledby` pointing at
 *   the visible title (never an unlabelled overlay);
 *   Esc closes;
 * - focus moves to the dialog (or its first focusable element) on open and
 *   is restored to the trigger on close;
 * - Tab/Shift+Tab cycle inside the dialog;
 * - one soft warm shadow (`shadow-float`) — the only elevated surface;
 * - backdrop clicks close (a stray tap can never confirm anything
 *   destructive: the confirm button is always explicit).
 *
 * Hand-rolled (no UI kit) so the focus contract is ours to test under
 * happy-dom (test/dialog.test.tsx).
 */

const FOCUSABLE =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

export interface DialogProps {
  open: boolean;
  onClose: () => void;
  /** Visible title — also the accessible name of the dialog. */
  title: ReactNode;
  children?: ReactNode;
  /** Optional footer actions (rendered after the body). */
  footer?: ReactNode;
}

export function Dialog({ open, onClose, title, children, footer }: DialogProps) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const restoreRef = useRef<HTMLElement | null>(null);

  const focusables = useCallback(
    (): HTMLElement[] =>
      Array.from(dialogRef.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? []),
    [],
  );

  useEffect(() => {
    if (!open) return;
    restoreRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const first = focusables()[0];
    (first ?? dialogRef.current)?.focus();
    return () => {
      restoreRef.current?.focus();
    };
  }, [open, focusables]);

  if (!open) return null;

  function handleKeyDown(event: React.KeyboardEvent) {
    if (event.key === "Escape") {
      event.preventDefault();
      onClose();
      return;
    }
    if (event.key !== "Tab") return;
    const items = focusables();
    if (items.length === 0) {
      event.preventDefault();
      return;
    }
    const first = items[0]!;
    const last = items[items.length - 1]!;
    const active = document.activeElement;
    if (event.shiftKey && (active === first || active === dialogRef.current)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && active === last) {
      event.preventDefault();
      first.focus();
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      {/* Backdrop: click closes, never confirms. */}
      <div
        className="absolute inset-0 bg-ink/40"
        aria-hidden="true"
        onClick={onClose}
      />
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        onKeyDown={handleKeyDown}
        className={`relative w-full max-w-md rounded-card border border-rule bg-surface p-6 shadow-float ${
          footer !== undefined ? "flex flex-col gap-4" : ""
        }`}
      >
        <h2 id={titleId} className="font-serif text-h3 text-ink">
          {title}
        </h2>
        {children !== undefined ? <div className="text-body text-ink">{children}</div> : null}
        {footer !== undefined ? <div className="flex flex-wrap justify-end gap-3">{footer}</div> : null}
      </div>
    </div>
  );
}

export default Dialog;