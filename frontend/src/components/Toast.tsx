import {useEffect, useState} from 'react';
import {createPortal} from 'react-dom';
import {useLocale} from '../i18n/LocaleContext';
import {Button} from './Button';

export type ToastTone = 'info' | 'success' | 'error';

export interface ToastRequest {
  message: string;
  actionLabel?: string;
  onAction?: () => void | Promise<void>;
  durationMs?: number;
  tone?: ToastTone;
}

interface ActiveToast extends ToastRequest {
  id: number;
  expiresAt: number;
  closing: boolean;
}

const toastListeners = new Set<(request: ToastRequest) => void>();
let toastSequence = 0;

export function showToast(request: ToastRequest): void {
  toastListeners.forEach((listener) => listener(request));
}

function ToneIcon({tone}: {tone: ToastTone}) {
  if (tone === 'success') {
    return (
      <svg className="toast-icon" viewBox="0 0 24 24" aria-hidden="true">
        <path fill="currentColor" d="M9 16.2 4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4z" />
      </svg>
    );
  }
  if (tone === 'error') {
    return (
      <svg className="toast-icon" viewBox="0 0 24 24" aria-hidden="true">
        <path fill="currentColor" d="M12 2 1 21h22L12 2zm1 15h-2v-2h2v2zm0-4h-2V9h2v4z" />
      </svg>
    );
  }
  return (
    <svg className="toast-icon" viewBox="0 0 24 24" aria-hidden="true">
      <path fill="currentColor" d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm1 15h-2v-6h2v6zm0-8h-2V7h2v2z" />
    </svg>
  );
}

export function ToastHost() {
  const {t} = useLocale();
  const [toasts, setToasts] = useState<ActiveToast[]>([]);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    function listener(request: ToastRequest): void {
      toastSequence += 1;
      const durationMs = request.durationMs ?? 8000;
      const nextToast: ActiveToast = {
        ...request,
        id: toastSequence,
        expiresAt: Date.now() + durationMs,
        closing: false,
        tone: request.tone || (request.onAction ? 'info' : 'success'),
      };
      setToasts((current) => [
        ...current.filter((toast) => toast.message !== request.message),
        nextToast,
      ]);
    }
    toastListeners.add(listener);
    return () => {
      toastListeners.delete(listener);
    };
  }, []);

  useEffect(() => {
    if (toasts.length === 0) return;
    const timer = window.setInterval(() => {
      const currentTime = Date.now();
      setNow(currentTime);
      setToasts((current) => current.map((toast) => {
        if (toast.closing || toast.expiresAt > currentTime) return toast;
        window.setTimeout(() => {
          setToasts((open) => open.filter((item) => item.id !== toast.id));
        }, 140);
        return {...toast, closing: true};
      }));
    }, 250);
    return () => window.clearInterval(timer);
  }, [toasts.length]);

  function dismiss(id: number) {
    setToasts((current) => current.map((toast) => (
      toast.id === id ? {...toast, closing: true} : toast
    )));
    window.setTimeout(() => {
      setToasts((current) => current.filter((toast) => toast.id !== id));
    }, 140);
  }

  return createPortal(
    <div className="toast-host" role="status">
      {toasts.map((toast) => {
        const tone = toast.tone || 'info';
        const secondsLeft = Math.max(0, Math.ceil((toast.expiresAt - now) / 1000));
        return (
          <div
            key={toast.id}
            className={`toast glass toast-tone-${tone}`}
            data-state={toast.closing ? 'closed' : 'open'}
          >
            <ToneIcon tone={tone} />
            <div className="toast-copy">
              <span>{toast.message}</span>
              {toast.onAction && (
                <span className="toast-countdown">
                  {t('toast.secondsLeft', {seconds: secondsLeft})}
                </span>
              )}
            </div>
            <div className="toast-actions">
              {toast.actionLabel && toast.onAction && (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    void Promise.resolve(toast.onAction?.()).finally(() => dismiss(toast.id));
                  }}
                >
                  {toast.actionLabel}
                </Button>
              )}
              <Button variant="ghost" size="sm" className="toast-dismiss" onClick={() => dismiss(toast.id)}>
                {t('toast.dismiss')}
              </Button>
            </div>
          </div>
        );
      })}
    </div>,
    document.body,
  );
}
