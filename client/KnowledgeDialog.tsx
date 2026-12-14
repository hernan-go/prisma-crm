import { useEffect, useId, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

export function KnowledgeDialog({
  title,
  children,
  close,
  className = '',
  returnFocus,
}: {
  title: string;
  children: ReactNode;
  close: () => void;
  className?: string;
  returnFocus?: () => HTMLElement | null;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const restoreFocus = useRef(returnFocus);
  const titleId = useId();
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const dialog = ref.current!;
    dialog.showModal();
    const initial = dialog.querySelector<HTMLElement>('[data-initial-focus]:not(:disabled)');
    (initial ?? (restoreFocus.current ? dialog.querySelector('h2') : null))?.focus();
    return () => {
      dialog.close();
      if (restoreFocus.current) {
        restoreFocus.current()?.focus();
        return;
      }
      if (previous?.isConnected) {
        const target =
          previous === document.body || previous.matches(':disabled')
            ? document.querySelector<HTMLElement>(
                'dialog[open] textarea, dialog[open] input, dialog[open] button:not(:disabled)',
              )
            : previous;
        target?.focus();
      }
    };
  }, []);
  return createPortal(
    <dialog
      className={`knowledge-notice ${className}`}
      ref={ref}
      aria-labelledby={titleId}
      onKeyDown={(event) => {
        if (!returnFocus || event.key !== 'Tab') return;
        const dialog = event.currentTarget;
        const controls = Array.from(
          dialog.querySelectorAll<HTMLElement>(
            'button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex="0"]',
          ),
        ).filter((control) => control.getClientRects().length > 0);
        const first = controls[0];
        const last = controls.at(-1);
        const active = document.activeElement;
        if (
          !first ||
          !last ||
          active === (event.shiftKey ? first : last) ||
          !controls.includes(active as HTMLElement)
        ) {
          event.preventDefault();
          (event.shiftKey ? last : first)?.focus();
        }
      }}
      onCancel={(event) => {
        event.preventDefault();
        event.stopPropagation();
        close();
      }}
    >
      <h2 id={titleId} tabIndex={returnFocus ? -1 : undefined}>
        {title}
      </h2>
      {children}
    </dialog>,
    document.body,
  );
}
