import {createContext, ReactNode, useContext, useEffect, useMemo, useState} from 'react';
import {GetDateFormatPattern, GetTimeFormatPattern} from '../../wailsjs/go/main/App';
import {setDateFormatPattern, setFormatLocale, setTimeFormatPattern} from '../utils/format';
import {INTL_LOCALE, translate, TranslationKey} from './translations';

interface LocaleContextValue {
  t: (key: TranslationKey, replacements?: Record<string, string | number>) => string;
  /** Undefined means formatting follows the OS/runtime locale. */
  intl: string | undefined;
  /** OS short-date pattern; empty when the platform has none. */
  dateFormatPattern: string;
}

interface OSFormats {
  date: string;
  time: string;
}

const LocaleContext = createContext<LocaleContextValue | null>(null);

export function LocaleProvider({children}: {children: ReactNode}) {
  const [osFormats, setOSFormats] = useState<OSFormats | null>(null);

  useEffect(() => {
    Promise.all([GetDateFormatPattern(), GetTimeFormatPattern()])
      .then(([date, time]) => setOSFormats({date, time}))
      .catch(() => setOSFormats({date: '', time: ''}));
  }, []);

  const value = useMemo<LocaleContextValue>(() => ({
    t: translate,
    intl: INTL_LOCALE,
    dateFormatPattern: osFormats?.date || '',
  }), [osFormats]);

  // Wait for the OS patterns so nothing renders in the wrong format first.
  if (!osFormats) {
    return null;
  }

  // The format helpers are plain functions shared by every call site, so the
  // active patterns have to be in place before children render.
  setFormatLocale(INTL_LOCALE);
  setDateFormatPattern(osFormats.date);
  setTimeFormatPattern(osFormats.time);

  return <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>;
}

export function useLocale(): LocaleContextValue {
  const context = useContext(LocaleContext);
  if (!context) {
    throw new Error('useLocale must be used within LocaleProvider');
  }
  return context;
}
