import {Calendar} from 'lucide-react';
import {ClipboardEvent, forwardRef, useEffect, useLayoutEffect, useMemo, useRef, useState} from 'react';
import {useLocale} from '../i18n/LocaleContext';
import {
  DateInputParts,
  datePartsFromISO,
  formatDateInputParts,
  getDateInputLayout,
  isoFromDateParts,
  parseDateInput,
} from '../utils/format';

interface DateInputProps {
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
  min?: string;
  max?: string;
  disabled?: boolean;
  enterKeyHint?: 'enter' | 'done' | 'go' | 'next' | 'previous' | 'search' | 'send';
}

function daysInMonth(year: number, month: number): number {
  return new Date(year, month, 0).getDate();
}

function wrap(value: number, min: number, max: number): number {
  if (value < min) return max;
  if (value > max) return min;
  return value;
}

function shouldAdvance(maxDigits: number, field: 'day' | 'month' | 'year', digits: string): boolean {
  if (digits.length >= maxDigits) return true;
  if (digits.length !== 1) return false;
  const value = Number(digits);
  if (field === 'month') return value >= 2;
  if (field === 'day') return value >= 4;
  return false;
}

function normalizeSegment(
  field: 'day' | 'month' | 'year',
  maxDigits: number,
  digits: string,
  parts: DateInputParts,
): string {
  let value = Number(digits);
  if (!Number.isFinite(value)) value = field === 'year' ? 2000 : 1;
  if (field === 'month') {
    value = Math.min(12, Math.max(1, value));
  } else if (field === 'day') {
    const year = Number(parts.year) || new Date().getFullYear();
    const month = Number(parts.month) || 1;
    value = Math.min(daysInMonth(year < 100 ? year + 2000 : year, month), Math.max(1, value));
  } else if (maxDigits === 2) {
    value = ((value % 100) + 100) % 100;
  } else {
    value = Math.min(9999, Math.max(1000, value));
  }
  return String(value).padStart(maxDigits, '0').slice(-maxDigits);
}

export const DateInput = forwardRef<HTMLInputElement, DateInputProps>(function DateInput(
  {value, onChange, required = false, min, max, disabled = false, enterKeyHint},
  forwardedRef,
) {
  const {t, dateFormatPattern} = useLocale();
  // The layout comes from the active OS pattern, so rebuild it when that changes.
  const layout = useMemo(() => getDateInputLayout(), [dateFormatPattern]);
  const pickerRef = useRef<HTMLInputElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const typedDigits = useRef('');
  const [parts, setParts] = useState<DateInputParts>(() => datePartsFromISO(value, layout));
  const [activeSegment, setActiveSegment] = useState(0);
  const [replaceNext, setReplaceNext] = useState(true);
  const [focused, setFocused] = useState(false);

  const {text, ranges} = formatDateInputParts(parts, layout);

  useEffect(() => {
    setParts(datePartsFromISO(value, layout));
  }, [value, layout]);

  useLayoutEffect(() => {
    if (!focused) return;
    const input = inputRef.current;
    const range = ranges[activeSegment];
    if (!input || !range) return;
    input.setSelectionRange(range.start, range.end);
  }, [focused, activeSegment, text, ranges]);

  function assignRef(node: HTMLInputElement | null) {
    inputRef.current = node;
    if (typeof forwardedRef === 'function') {
      forwardedRef(node);
    } else if (forwardedRef) {
      forwardedRef.current = node;
    }
  }

  function inRange(iso: string): boolean {
    if (min && iso < min) return false;
    if (max && iso > max) return false;
    return true;
  }

  function commitParts(nextParts: DateInputParts) {
    setParts(nextParts);
    const iso = isoFromDateParts(nextParts);
    if (iso && inRange(iso)) {
      onChange(iso);
    }
  }

  function selectSegment(index: number) {
    const nextIndex = Math.max(0, Math.min(layout.segments.length - 1, index));
    setActiveSegment(nextIndex);
    typedDigits.current = '';
    setReplaceNext(true);
  }

  function typeDigit(digit: string) {
    const segment = layout.segments[activeSegment];
    const nextDigits = (replaceNext ? digit : `${typedDigits.current}${digit}`).slice(0, segment.maxDigits);
    typedDigits.current = nextDigits;

    if (shouldAdvance(segment.maxDigits, segment.field, nextDigits)) {
      const normalized = normalizeSegment(segment.field, segment.maxDigits, nextDigits, parts);
      commitParts({...parts, [segment.field]: normalized});
      if (activeSegment < layout.segments.length - 1) {
        selectSegment(activeSegment + 1);
      } else {
        typedDigits.current = normalized;
        setReplaceNext(true);
      }
      return;
    }

    setParts({...parts, [segment.field]: nextDigits.padStart(segment.maxDigits, '0')});
    setReplaceNext(false);
  }

  function stepSegment(delta: number) {
    const segment = layout.segments[activeSegment];
    const year = Number(parts.year) || new Date().getFullYear();
    const month = Number(parts.month) || 1;
    const day = Number(parts.day) || 1;
    const nextParts = {...parts};

    if (segment.field === 'day') {
      const fullYear = year < 100 ? year + 2000 : year;
      nextParts.day = String(wrap(day + delta, 1, daysInMonth(fullYear, month))).padStart(2, '0');
    } else if (segment.field === 'month') {
      const nextMonth = wrap(month + delta, 1, 12);
      const fullYear = year < 100 ? year + 2000 : year;
      nextParts.month = String(nextMonth).padStart(2, '0');
      nextParts.day = String(Math.min(day, daysInMonth(fullYear, nextMonth))).padStart(2, '0');
    } else if (segment.maxDigits === 2) {
      nextParts.year = String(wrap(year + delta, 0, 99)).padStart(2, '0');
    } else {
      nextParts.year = String(Math.min(9999, Math.max(1000, year + delta))).padStart(4, '0');
    }

    commitParts(nextParts);
    typedDigits.current = nextParts[segment.field];
    setReplaceNext(true);
  }

  function openPicker() {
    const picker = pickerRef.current;
    if (!picker || disabled) return;
    if (typeof picker.showPicker === 'function') {
      try {
        picker.showPicker();
        return;
      } catch {
        // Fall through to a click if the picker API is unavailable.
      }
    }
    picker.click();
  }

  function handlePaste(event: ClipboardEvent<HTMLInputElement>) {
    const pasted = event.clipboardData.getData('text');
    const parsed = parseDateInput(pasted, layout);
    if (!parsed || !inRange(parsed)) return;
    event.preventDefault();
    onChange(parsed);
    selectSegment(0);
  }

  return (
    <div className="date-input">
      <input
        ref={assignRef}
        className="date-input-text"
        type="text"
        inputMode="numeric"
        autoComplete="off"
        spellCheck={false}
        value={text}
        required={required}
        disabled={disabled}
        enterKeyHint={enterKeyHint}
        onFocus={() => {
          setFocused(true);
          selectSegment(0);
        }}
        onBlur={() => {
          setFocused(false);
          const iso = isoFromDateParts(parts);
          if (iso && inRange(iso)) {
            onChange(iso);
            setParts(datePartsFromISO(iso, layout));
          } else if (value) {
            setParts(datePartsFromISO(value, layout));
          } else if (!required) {
            onChange('');
          }
          typedDigits.current = '';
          setReplaceNext(true);
        }}
        onMouseUp={() => {
          const caret = inputRef.current?.selectionStart ?? 0;
          let index = ranges.findIndex((range) => caret <= range.end);
          if (index === -1) index = ranges.length - 1;
          selectSegment(index);
        }}
        onChange={() => undefined}
        onPaste={handlePaste}
        onKeyDown={(event) => {
          if (event.key >= '0' && event.key <= '9') {
            event.preventDefault();
            typeDigit(event.key);
            return;
          }
          if (event.key === 'ArrowRight') {
            event.preventDefault();
            selectSegment(activeSegment + 1);
            return;
          }
          if (event.key === 'ArrowLeft') {
            event.preventDefault();
            selectSegment(activeSegment - 1);
            return;
          }
          if (event.key === 'ArrowUp') {
            event.preventDefault();
            stepSegment(1);
            return;
          }
          if (event.key === 'ArrowDown') {
            event.preventDefault();
            stepSegment(-1);
            return;
          }
          if (event.key === 'Tab' && !event.shiftKey && activeSegment < layout.segments.length - 1) {
            event.preventDefault();
            selectSegment(activeSegment + 1);
            return;
          }
          if (event.key === 'Tab' && event.shiftKey && activeSegment > 0) {
            event.preventDefault();
            selectSegment(activeSegment - 1);
            return;
          }
          if (event.key === 'Home') {
            event.preventDefault();
            selectSegment(0);
            return;
          }
          if (event.key === 'End') {
            event.preventDefault();
            selectSegment(layout.segments.length - 1);
            return;
          }
          if (event.key === 'Backspace' || event.key === 'Delete') {
            event.preventDefault();
            const segment = layout.segments[activeSegment];
            if (typedDigits.current && !replaceNext) {
              typedDigits.current = typedDigits.current.slice(0, -1);
              setParts({
                ...parts,
                [segment.field]: typedDigits.current.padStart(segment.maxDigits, '0'),
              });
              return;
            }
            if (activeSegment > 0 && replaceNext) {
              selectSegment(activeSegment - 1);
            }
          }
        }}
      />
      <button
        type="button"
        className="date-input-pick"
        disabled={disabled}
        aria-label={t('common.pickDate')}
        tabIndex={-1}
        onClick={openPicker}
      >
        <Calendar size={16} aria-hidden="true" />
      </button>
      <input
        ref={pickerRef}
        className="date-input-native"
        type="date"
        tabIndex={-1}
        aria-hidden="true"
        value={/^\d{4}-\d{2}-\d{2}$/.test(value) ? value : ''}
        min={min}
        max={max}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
      />
    </div>
  );
});