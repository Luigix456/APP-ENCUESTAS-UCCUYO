import { useEffect, useRef, type RefObject } from 'react';

let openDialogs = 0;
let previousBodyOverflow = '';

export function useDialogFocus(
  panelRef: RefObject<HTMLElement | null>,
  open: boolean,
  onClose: () => void,
  closeDisabled = false
) {
  const optionsRef = useRef({ closeDisabled, onClose });

  useEffect(() => {
    optionsRef.current = { closeDisabled, onClose };
  }, [closeDisabled, onClose]);

  useEffect(() => {
    if (!open || !panelRef.current) return;

    const panel = panelRef.current;
    const focused = document.activeElement;
    const opener = focused instanceof HTMLElement && !panel.contains(focused) ? focused : null;

    if (openDialogs === 0) {
      previousBodyOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
    }
    openDialogs += 1;

    function getControls() {
      return [...panel.querySelectorAll<HTMLElement>('button, a[href], input, select, textarea, summary, [tabindex]')]
        .filter((control) =>
          control.tabIndex >= 0 && !control.matches(':disabled') && control.getClientRects().length > 0
          && control.closest('[data-dialog-scope]') === panel
        );
    }

    function isTopDialog() {
      const dialogs = document.querySelectorAll('[data-dialog-scope]');
      return dialogs[dialogs.length - 1] === panel;
    }

    const focusTimer = window.setTimeout(() => {
      if (!isTopDialog() || panel.contains(document.activeElement)) return;
      const controls = getControls();
      const initial = controls.find((control) => control.hasAttribute('data-dialog-focus'))
        ?? controls.find((control) => control.matches('input, select, textarea'));
      (initial ?? controls[0] ?? panel).focus();
    }, 0);

    function onKeyDown(event: KeyboardEvent) {
      if (!isTopDialog() || event.defaultPrevented) return;

      if (event.key === 'Escape') {
        event.preventDefault();
        if (!optionsRef.current.closeDisabled) optionsRef.current.onClose();
        return;
      }
      if (event.key !== 'Tab') return;

      const controls = getControls();
      const first = controls[0];
      const last = controls[controls.length - 1];
      const active = document.activeElement;
      const shouldWrap = event.shiftKey ? active === first : active === last;

      if (!first || !panel.contains(active) || active === panel || shouldWrap) {
        event.preventDefault();
        ((event.shiftKey ? last : first) ?? panel).focus();
      }
    }

    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener('keydown', onKeyDown);
      openDialogs -= 1;
      if (openDialogs === 0) document.body.style.overflow = previousBodyOverflow;
      if (opener?.isConnected) opener.focus({ preventScroll: true });
    };
  }, [open, panelRef]);
}
