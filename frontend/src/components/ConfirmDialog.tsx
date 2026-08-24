import {ReactNode} from 'react';
import {useLocale} from '../i18n/LocaleContext';
import {Button} from './Button';
import {Modal} from './Modal';

interface ConfirmDialogProps {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  busy?: boolean;
  panelClassName?: string;
  onConfirm: () => void;
  onCancel: () => void;
  children?: ReactNode;
}

function WarningIcon() {
  return (
    <svg className="confirm-warning-icon" viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
      <path
        fill="currentColor"
        d="M1 21h22L12 2 1 21zm12-3h-2v-2h2v2zm0-4h-2v-4h2v4z"
      />
    </svg>
  );
}

export function ConfirmDialog({
  title,
  message,
  confirmLabel,
  cancelLabel,
  danger = false,
  busy = false,
  panelClassName,
  onConfirm,
  onCancel,
  children,
}: ConfirmDialogProps) {
  const {t} = useLocale();
  const resolvedConfirmLabel = confirmLabel ?? t('confirm.default');
  const resolvedCancelLabel = cancelLabel ?? t('common.cancel');

  return (
    <Modal
      onClose={busy ? undefined : onCancel}
      panelClassName={panelClassName || 'modal-panel'}
    >
      <div className={danger ? 'confirm-title-row' : undefined}>
        {danger && <WarningIcon />}
        <h2>{title}</h2>
      </div>
      <p className="muted">{message}</p>
      {children}
      <Modal.Footer>
        <Button variant="ghost" onClick={onCancel} disabled={busy}>
          {resolvedCancelLabel}
        </Button>
        <Button
          variant={danger ? 'danger' : 'primary'}
          loading={busy}
          onClick={onConfirm}
        >
          {resolvedConfirmLabel}
        </Button>
      </Modal.Footer>
    </Modal>
  );
}
