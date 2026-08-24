import {useLocale} from '../i18n/LocaleContext';

export function Help() {
  const {t} = useLocale();
  const shortcutModifier = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent) ? '⌘' : 'Ctrl';

  return (
    <div className="page-stack">
      <header className="page-header">
        <div>
          <p className="eyebrow">{t('help.eyebrow')}</p>
          <h1>{t('help.title')}</h1>
        </div>
      </header>

      <div className="help-sections">
        <article className="glass panel">
          <h2>{t('help.vaultTitle')}</h2>
          <p>{t('help.vaultBody')}</p>
        </article>
        <article className="glass panel">
          <h2>{t('help.pinTitle')}</h2>
          <p>{t('help.pinBody')}</p>
        </article>
        <article className="glass panel">
          <h2>{t('help.recoveryTitle')}</h2>
          <p>{t('help.recoveryBody')}</p>
        </article>
        <article className="glass panel">
          <h2>{t('help.pricesTitle')}</h2>
          <p>{t('help.pricesBody')}</p>
        </article>
        <article className="glass panel">
          <h2>{t('help.backupTitle')}</h2>
          <p>{t('help.backupBody')}</p>
        </article>
        <article className="glass panel">
          <h2>{t('help.migrateTitle')}</h2>
          <p>{t('help.migrateBody')}</p>
        </article>
        <article className="glass panel">
          <h2>{t('help.updatesTitle')}</h2>
          <p>{t('help.updatesBody')}</p>
        </article>
        <article className="glass panel">
          <h2>{t('help.shortcutsTitle')}</h2>
          <p>{t('help.shortcutsBody')}</p>
          <ul className="help-shortcut-list">
            <li>
              <span>{t('help.shortcutLock')}</span>
              <kbd>{shortcutModifier}+L</kbd>
            </li>
            <li>
              <span>{t('help.shortcutNew')}</span>
              <kbd>{shortcutModifier}+N</kbd>
            </li>
            <li>
              <span>{t('help.shortcutSearch')}</span>
              <kbd>{shortcutModifier}+F</kbd>
            </li>
            <li>
              <span>{t('help.shortcutSettings')}</span>
              <kbd>{shortcutModifier}+,</kbd>
            </li>
            <li>
              <span>{t('help.shortcutBack')}</span>
              <kbd>Esc</kbd>
            </li>
            <li>
              <span>{t('help.shortcutViews')}</span>
              <kbd>{shortcutModifier}+1…7</kbd>
            </li>
          </ul>
        </article>
      </div>
    </div>
  );
}
