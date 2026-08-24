import {ReactNode, useEffect, useId, useRef, useState} from 'react';
import {createPortal} from 'react-dom';
import {useLocale} from '../i18n/LocaleContext';
import {Button} from './Button';

const FOCUSABLE = 'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

interface ModalProps {
  children: ReactNode;
  onClose?: () => void;
  onBackdropClick?: () => void;
  className?: string;
  panelClassName?: string;
  labelledBy?: string;
  dirty?: boolean;
}

interface ModalHeaderProps {
  title: string;
  description?: string;
  titleId?: string;
}

interface ModalSectionProps {
  children: ReactNode;
  className?: string;
}

function getFocusable(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
    (element) => !element.hasAttribute('disabled') && element.tabIndex !== -1,
  );
}

export function Modal({
  children,
  onClose,
  onBackdropClick,
  className = '',
  panelClassName = 'modal-panel',
  labelledBy,
  dirty = false,
}: ModalProps) {
  const {t} = useLocale();
  const generatedTitleId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const [state, setState] = useState<'open' | 'closed'>('open');
  const [showDiscard, setShowDiscard] = useState(false);
  const closeHandler = onClose ?? onBackdropClick;

  function finishClose() {
    closeHandler?.();
  }

  function requestClose() {
    if (!closeHandler) return;
    if (dirty) {
      setShowDiscard(true);
      return;
    }
    setState('closed');
    window.setTimeout(finishClose, 140);
  }

  useEffect(() => {
    previousFocusRef.current = document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const panel = panelRef.current;
    const initial = panel?.querySelector<HTMLElement>('[data-autofocus], input, select, textarea, button');
    initial?.focus();
    return () => {
      document.body.style.overflow = previousOverflow;
      previousFocusRef.current?.focus();
    };
  }, []);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        // WKWebView beeps on macOS unless Escape is marked handled.
        event.preventDefault();
        event.stopPropagation();
        if (showDiscard) {
          setShowDiscard(false);
          return;
        }
        requestClose();
        return;
      }
      if (event.key !== 'Tab' || !panelRef.current) return;
      const focusable = getFocusable(panelRef.current);
      if (focusable.length === 0) {
        event.preventDefault();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;
      if (event.shiftKey && active === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  return createPortal(
    <div
      className={`modal-backdrop ${className}`.trim()}
      data-state={state}
      onClick={closeHandler ? requestClose : undefined}
      role="presentation"
    >
      <div
        ref={panelRef}
        className={`glass panel ${panelClassName}`.trim()}
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy || generatedTitleId}
        onClick={(event) => event.stopPropagation()}
      >
        {children}
        {showDiscard && (
          <div className="stack">
            <p className="muted">{t('modal.discardBody')}</p>
            <div className="button-row">
              <Button variant="ghost" onClick={() => setShowDiscard(false)}>
                {t('common.cancel')}
              </Button>
              <Button
                variant="dangerQuiet"
                onClick={() => {
                  setShowDiscard(false);
                  setState('closed');
                  window.setTimeout(finishClose, 140);
                }}
              >
                {t('modal.discard')}
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}

function ModalHeader({title, description, titleId}: ModalHeaderProps) {
  return (
    <div className="modal-header">
      <h2 id={titleId}>{title}</h2>
      {description && <p className="muted">{description}</p>}
    </div>
  );
}

function ModalBody({children, className = ''}: ModalSectionProps) {
  return <div className={`modal-body ${className}`.trim()}>{children}</div>;
}

function ModalFooter({children, className = ''}: ModalSectionProps) {
  return <div className={`modal-footer button-row ${className}`.trim()}>{children}</div>;
}

Modal.Header = ModalHeader;
Modal.Body = ModalBody;
Modal.Footer = ModalFooter;