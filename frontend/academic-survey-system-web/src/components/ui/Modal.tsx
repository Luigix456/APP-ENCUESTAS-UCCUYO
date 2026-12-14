import { useId, useRef, type ReactNode } from 'react';
import { Icon, IconButton } from './Icon';
import { useDialogFocus } from './useDialogFocus';

interface ModalProps {
  open: boolean;
  title: string;
  description?: string;
  children: ReactNode;
  footer?: ReactNode;
  onClose: () => void;
  size?: 'small' | 'medium' | 'large';
  closeDisabled?: boolean;
}

export function Modal({
  open,
  title,
  description,
  children,
  footer,
  onClose,
  size = 'medium',
  closeDisabled = false
}: ModalProps) {
  const titleId = useId();
  const descriptionId = useId();
  const panelRef = useRef<HTMLElement | null>(null);

  useDialogFocus(panelRef, open, onClose, closeDisabled);

  if (!open) {
    return null;
  }

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(event) => {
        if (event.currentTarget === event.target && !closeDisabled) {
          onClose();
        }
      }}
      role="presentation"
    >
      <section
        ref={panelRef}
        aria-describedby={description ? descriptionId : undefined}
        aria-labelledby={titleId}
        aria-modal="true"
        data-dialog-scope
        className={`modal-panel modal-panel--${size}`}
        role="dialog"
        tabIndex={-1}
      >
        <header className="modal-header">
          <div>
            <h3 id={titleId}>{title}</h3>
            {description ? <p id={descriptionId}>{description}</p> : null}
          </div>
          <IconButton disabled={closeDisabled} icon="close" label="Cerrar ventana" onClick={onClose} />
        </header>
        <div className="modal-body">{children}</div>
        {footer ? <footer className="modal-footer">{footer}</footer> : null}
      </section>
    </div>
  );
}

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'primary' | 'danger';
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = 'Confirmar',
  cancelLabel = 'Cancelar',
  tone = 'primary',
  busy = false,
  onConfirm,
  onCancel
}: ConfirmDialogProps) {
  return (
    <Modal
      closeDisabled={busy}
      description={message}
      onClose={onCancel}
      open={open}
      size="small"
      title={title}
      footer={
        <div className="modal-footer-actions">
          <button data-dialog-focus className="secondary-button" disabled={busy} onClick={onCancel} type="button">
            {cancelLabel}
          </button>
          <button
            className={tone === 'danger' ? 'danger-button' : 'primary-button'}
            disabled={busy}
            onClick={onConfirm}
            type="button"
          >
            {busy ? 'Procesando...' : confirmLabel}
          </button>
        </div>
      }
    >
      <div className={`confirm-dialog-icon confirm-dialog-icon--${tone}`} aria-hidden="true">
        <Icon name={tone === 'danger' ? 'warning' : 'check'} />
      </div>
    </Modal>
  );
}
