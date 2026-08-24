import {useState} from 'react';
import {useLocale} from '../i18n/LocaleContext';
import {UpdateDownloadProgress} from '../utils/updateProgress';
import {Button} from './Button';
import {Modal} from './Modal';

interface UpdateDialogProps {
  version: string;
  releaseNotes?: string;
  busy: boolean;
  progress: UpdateDownloadProgress | null;
  error?: string;
  onLater: () => void;
  onSkip: () => void;
  onInstall: () => void;
}

export function UpdateDialog({
  version,
  releaseNotes,
  busy,
  progress,
  error,
  onLater,
  onSkip,
  onInstall,
}: UpdateDialogProps) {
  const {t} = useLocale();
  const [notesOpen, setNotesOpen] = useState(false);
  const hasKnownTotal = progress !== null && progress.total > 0 && progress.percent >= 0;
  const percent = hasKnownTotal ? Math.min(100, Math.round(progress.percent)) : null;

  return (
    <Modal onClose={busy ? undefined : onLater} panelClassName="modal-panel modal-panel-update">
      <Modal.Header
        title={t('settings.updateConfirmTitle')}
        description={t('settings.updateConfirmBody', {version})}
      />
      {releaseNotes ? (
        <details
          className="release-notes-disclosure"
          open={notesOpen}
          onToggle={(event) => setNotesOpen(event.currentTarget.open)}
        >
          <summary>{t('settings.whatsNew')}</summary>
          <pre className="release-notes muted small">{releaseNotes}</pre>
        </details>
      ) : null}
      {busy ? (
        <div className="update-progress" aria-live="polite">
          <div
            className={`update-progress-track${hasKnownTotal ? '' : ' is-indeterminate'}`}
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={percent ?? undefined}
          >
            <div
              className="update-progress-fill"
              style={hasKnownTotal ? {width: `${percent}%`} : undefined}
            />
          </div>
          <p className="muted small">
            {percent !== null
              ? t('settings.updateProgress', {percent})
              : t('settings.updateProgressIndeterminate')}
          </p>
        </div>
      ) : null}
      {error ? <p className="error-text">{error}</p> : null}
      <Modal.Footer className="update-dialog-actions">
        <Button variant="ghost" onClick={onLater} disabled={busy}>
          {t('settings.updateLater')}
        </Button>
        <Button variant="secondary" onClick={onSkip} disabled={busy}>
          {t('settings.updateSkip')}
        </Button>
        <Button variant="primary" onClick={onInstall} loading={busy}>
          {t('settings.updateConfirmAction')}
        </Button>
      </Modal.Footer>
    </Modal>
  );
}
