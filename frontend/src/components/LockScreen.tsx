import {FormEvent, useEffect, useRef, useState} from 'react';
import {Check, Copy} from 'lucide-react';
import {
  GetBiometricStatus,
  RecoverWithKey,
  SaveRecoveryKitFromKey,
  SetupVault,
  Unlock,
  UnlockWithBiometric,
  VaultExists,
} from '../../wailsjs/go/main/App';
import {useLocale} from '../i18n/LocaleContext';
import {BiometricStatus} from '../types';
import {formatAppError, isUserCancelled} from '../utils/errors';
import {isCompletePin, PinInput} from './PinInput';

interface LockScreenProps {
  onUnlocked: () => void;
  /** When true, request biometrics once on first unlock view (cold start). */
  autoPromptBiometric?: boolean;
}

type Mode = 'loading' | 'setup' | 'unlock' | 'recover' | 'recoveryShown';

const minimumBackgroundDurationMilliseconds = 500;

export function LockScreen({onUnlocked, autoPromptBiometric = false}: LockScreenProps) {
  const {t} = useLocale();
  const [mode, setMode] = useState<Mode>('loading');
  const [pin, setPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [recoveryKey, setRecoveryKey] = useState('');
  const [newPin, setNewPin] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [shownRecoveryKey, setShownRecoveryKey] = useState('');
  const [copied, setCopied] = useState(false);
  const [biometric, setBiometric] = useState<BiometricStatus | null>(null);
  const [biometricBusy, setBiometricBusy] = useState(false);
  const confirmPinContainerRef = useRef<HTMLLabelElement | null>(null);
  const busyRef = useRef(false);
  const biometricBusyRef = useRef(false);
  const pinRef = useRef('');
  const recoveryKeyRef = useRef('');
  const startupPromptedRef = useRef(false);
  const backgroundedAtRef = useRef<number | null>(null);
  const tryBiometricUnlockRef = useRef<() => Promise<void>>(async () => undefined);

  useEffect(() => {
    VaultExists()
      .then((exists) => setMode(exists ? 'unlock' : 'setup'))
      .catch(() => setMode('setup'));
  }, []);

  useEffect(() => {
    if (mode !== 'unlock') return;
    GetBiometricStatus()
      .then((status) => setBiometric(status as BiometricStatus))
      .catch(() => setBiometric(null));
  }, [mode]);

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 2000);
    return () => window.clearTimeout(timer);
  }, [copied]);

  useEffect(() => {
    busyRef.current = busy;
  }, [busy]);

  useEffect(() => {
    pinRef.current = pin;
  }, [pin]);

  useEffect(() => {
    recoveryKeyRef.current = recoveryKey;
  }, [recoveryKey]);

  function discardSheetFocusLoss() {
    // The Touch ID sheet steals window focus. Drop that blur so Cancel/Escape
    // does not look like a return from the background and re-prompt.
    if (document.visibilityState !== 'hidden') {
      backgroundedAtRef.current = null;
    }
  }

  async function tryBiometricUnlock() {
    if (busyRef.current || biometricBusyRef.current) return;
    setError('');
    biometricBusyRef.current = true;
    setBiometricBusy(true);
    try {
      await UnlockWithBiometric();
      onUnlocked();
    } catch (err) {
      if (!isUserCancelled(err)) {
        setError(formatAppError(err));
        GetBiometricStatus()
          .then((status) => setBiometric(status as BiometricStatus))
          .catch(() => setBiometric(null));
      }
    } finally {
      discardSheetFocusLoss();
      biometricBusyRef.current = false;
      setBiometricBusy(false);
    }
  }

  tryBiometricUnlockRef.current = tryBiometricUnlock;

  // Cold start only: prompt once when the unlock screen first becomes ready.
  useEffect(() => {
    if (mode !== 'unlock' || !biometric?.enabled || !autoPromptBiometric) {
      return;
    }
    if (startupPromptedRef.current) {
      return;
    }
    startupPromptedRef.current = true;
    void tryBiometricUnlockRef.current();
  }, [mode, biometric?.enabled, autoPromptBiometric]);

  // After the window was in the background, prompt once on return while locked.
  useEffect(() => {
    if (mode !== 'unlock' || !biometric?.enabled) {
      return;
    }

    function markBackground(fromWindowBlur: boolean) {
      // A system biometric sheet blurs the window but does not hide it.
      if (fromWindowBlur && biometricBusyRef.current) {
        return;
      }
      if (backgroundedAtRef.current === null) {
        backgroundedAtRef.current = Date.now();
      }
    }

    function maybePromptOnForeground() {
      if (biometricBusyRef.current) {
        return;
      }
      const backgroundedAt = backgroundedAtRef.current;
      if (backgroundedAt === null) {
        return;
      }
      if (document.visibilityState === 'hidden') {
        return;
      }
      backgroundedAtRef.current = null;
      if (Date.now() - backgroundedAt < minimumBackgroundDurationMilliseconds) {
        return;
      }
      void tryBiometricUnlockRef.current();
    }

    function onVisibilityChange() {
      if (document.visibilityState === 'hidden') {
        markBackground(false);
        return;
      }
      maybePromptOnForeground();
    }

    function onWindowBlur() {
      markBackground(true);
    }

    window.addEventListener('blur', onWindowBlur);
    window.addEventListener('focus', maybePromptOnForeground);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.removeEventListener('blur', onWindowBlur);
      window.removeEventListener('focus', maybePromptOnForeground);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [mode, biometric?.enabled]);

  async function submitSetup(setupPin: string, setupConfirmPin: string) {
    if (busyRef.current) return;
    setError('');
    if (!isCompletePin(setupPin) || !isCompletePin(setupConfirmPin)) {
      setError(t('lock.pinExact'));
      return;
    }
    if (setupPin !== setupConfirmPin) {
      setError(t('lock.pinMismatch'));
      return;
    }
    setBusy(true);
    try {
      const result = await SetupVault(setupPin);
      setShownRecoveryKey(result.recoveryKey);
      setMode('recoveryShown');
    } catch (err) {
      setError(formatAppError(err));
    } finally {
      setBusy(false);
    }
  }

  async function submitUnlock(unlockPin: string) {
    if (busyRef.current || biometricBusyRef.current) return;
    setError('');
    if (!isCompletePin(unlockPin)) {
      setError(t('lock.pinExact'));
      return;
    }
    setBusy(true);
    try {
      await Unlock(unlockPin);
      onUnlocked();
    } catch (err) {
      setError(formatAppError(err));
      setPin('');
    } finally {
      setBusy(false);
    }
  }

  async function submitRecover(recoverPin: string, key: string) {
    if (busyRef.current) return;
    setError('');
    if (!isCompletePin(recoverPin)) {
      setError(t('lock.pinExact'));
      return;
    }
    if (!key.trim()) {
      return;
    }
    setBusy(true);
    try {
      await RecoverWithKey(key.trim(), recoverPin);
      onUnlocked();
    } catch (err) {
      setError(formatAppError(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleSetup(event: FormEvent) {
    event.preventDefault();
    await submitSetup(pin, confirmPin);
  }

  async function handleUnlock(event: FormEvent) {
    event.preventDefault();
    await submitUnlock(pin);
  }

  async function handleRecover(event: FormEvent) {
    event.preventDefault();
    await submitRecover(newPin, recoveryKey);
  }

  async function handleCopyRecoveryKey() {
    try {
      await navigator.clipboard.writeText(shownRecoveryKey);
      setCopied(true);
    } catch {
      setError(t('lock.copyFailed'));
    }
  }

  if (mode === 'loading') {
    return (
      <div className="lock-screen">
        <div className="glass lock-panel fade-in">
          <p className="brand-mark">{t('lock.brand')}</p>
          <p className="muted">{t('lock.opening')}</p>
        </div>
      </div>
    );
  }

  if (mode === 'recoveryShown') {
    return (
      <div className="lock-screen">
        <div className="glass lock-panel fade-in">
          <p className="brand-mark">{t('lock.brand')}</p>
          <h1>{t('lock.saveRecoveryTitle')}</h1>
          <p className="muted">{t('lock.saveRecoveryBody')}</p>
          <div className="recovery-key-row">
            <div className="recovery-key">{shownRecoveryKey}</div>
            <button
              className={`btn copy-btn ${copied ? 'btn-success' : 'btn-ghost'}`}
              type="button"
              onClick={handleCopyRecoveryKey}
              aria-label={copied ? t('lock.copied') : t('lock.copy')}
              title={copied ? t('lock.copied') : t('lock.copy')}
            >
              {copied ? <Check size={18} strokeWidth={2.25} aria-hidden="true" /> : <Copy size={18} strokeWidth={2.25} aria-hidden="true" />}
            </button>
          </div>
          <div className="stack lock-actions">
            <button
              className="btn btn-ghost"
              type="button"
              onClick={() => {
                void SaveRecoveryKitFromKey(shownRecoveryKey).catch((err) => {
                  if (!isUserCancelled(err)) {
                    setError(formatAppError(err));
                  }
                });
              }}
            >
              {t('lock.saveRecoveryKit')}
            </button>
            {error && <p className="error-text">{error}</p>}
            <button className="btn btn-primary" type="button" onClick={onUnlocked}>
              {t('lock.continue')}
            </button>
          </div>
        </div>
      </div>
    );
  }

  const title =
    mode === 'setup' ? t('lock.setupTitle') :
      mode === 'recover' ? t('lock.recoverTitle') :
        t('lock.unlockTitle');
  const body =
    mode === 'setup' ? t('lock.setupBody') :
      mode === 'recover' ? t('lock.recoverBody') :
        t('lock.unlockBody');
  const platformLabel = biometric?.platformLabel || t('lock.biometricFallback');
  const unlockDisabled = busy || biometricBusy || !isCompletePin(pin);

  return (
    <div className="lock-screen">
      <div className="glass lock-panel fade-in">
        <p className="brand-mark">{t('lock.brand')}</p>
        <h1>{title}</h1>
        <p className="muted">{body}</p>

        {mode === 'setup' && (
          <form className="stack" onSubmit={handleSetup}>
            <label>
              {t('lock.pinLabel')}
              <PinInput
                id="setup-pin"
                value={pin}
                onChange={setPin}
                onComplete={() => {
                  const confirmInput = confirmPinContainerRef.current?.querySelector('input');
                  confirmInput?.focus();
                }}
                disabled={busy}
                autoFocus
                hasError={Boolean(error)}
                ariaLabel={t('lock.pinLabel')}
              />
            </label>
            <label ref={confirmPinContainerRef}>
              {t('lock.confirmPinLabel')}
              <PinInput
                id="setup-confirm-pin"
                value={confirmPin}
                onChange={setConfirmPin}
                onComplete={(completedConfirm) => {
                  void submitSetup(pinRef.current, completedConfirm);
                }}
                disabled={busy}
                hasError={Boolean(error)}
                ariaLabel={t('lock.confirmPinLabel')}
              />
            </label>
            <button className="btn btn-primary" type="submit" disabled={busy || !isCompletePin(pin) || !isCompletePin(confirmPin)}>
              {t('lock.createVault')}
            </button>
          </form>
        )}

        {mode === 'unlock' && (
          <form className="stack" onSubmit={handleUnlock}>
            {biometricBusy && biometric?.enabled && (
              <p className="muted small">{t('lock.biometricBusy', {platform: platformLabel})}</p>
            )}
            <label>
              {t('lock.pinLabel')}
              <PinInput
                id="unlock-pin"
                value={pin}
                onChange={setPin}
                onComplete={(completedPin) => {
                  void submitUnlock(completedPin);
                }}
                disabled={busy || biometricBusy}
                autoFocus
                hasError={Boolean(error)}
                ariaLabel={t('lock.pinLabel')}
              />
            </label>
            <button className="btn btn-primary" type="submit" disabled={unlockDisabled}>
              {t('lock.unlock')}
            </button>
            {biometric?.enabled && (
              <button
                className="btn btn-secondary"
                type="button"
                disabled={busy || biometricBusy}
                onClick={() => {
                  void tryBiometricUnlock();
                }}
              >
                {t('lock.useBiometric', {platform: platformLabel})}
              </button>
            )}
            <button
              className="btn btn-ghost"
              type="button"
              disabled={busy || biometricBusy}
              onClick={() => {
                setError('');
                setMode('recover');
              }}
            >
              {t('lock.forgotPin')}
            </button>
          </form>
        )}

        {mode === 'recover' && (
          <form className="stack" onSubmit={handleRecover}>
            <label>
              {t('lock.recoveryKey')}
              <textarea
                rows={3}
                value={recoveryKey}
                onChange={(event) => setRecoveryKey(event.target.value)}
              />
            </label>
            <label>
              {t('lock.newPinLabel')}
              <PinInput
                id="recover-pin"
                value={newPin}
                onChange={setNewPin}
                onComplete={(completedPin) => {
                  void submitRecover(completedPin, recoveryKeyRef.current);
                }}
                disabled={busy}
                hasError={Boolean(error)}
                ariaLabel={t('lock.newPinLabel')}
              />
            </label>
            <button className="btn btn-primary" type="submit" disabled={busy || !isCompletePin(newPin)}>
              {t('lock.restoreVault')}
            </button>
            <button
              className="btn btn-ghost"
              type="button"
              onClick={() => {
                setError('');
                setMode('unlock');
              }}
            >
              {t('lock.backToUnlock')}
            </button>
          </form>
        )}

        {error && <p className="error-text">{error}</p>}
      </div>
    </div>
  );
}
