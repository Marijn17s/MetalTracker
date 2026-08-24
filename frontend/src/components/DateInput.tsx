import {Calendar, ChevronLeft, ChevronRight} from 'lucide-react';
import {ClipboardEvent, CSSProperties, forwardRef, useEffect, useLayoutEffect, useMemo, useRef, useState} from 'react';
import {createPortal} from 'react-dom';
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

function parseISODate(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00`);
  return Number.isNaN(date.getTime()) ? null : date;
}

function toISODate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function addMonths(date: Date, delta: number): Date {
  return new Date(date.getFullYear(), date.getMonth() + delta, 1);
}

function weekdayLabels(): string[] {
  const formatter = new Intl.DateTimeFormat(undefined, {weekday: 'short'});
  return Array.from({length: 7}, (_, index) => formatter.format(new Date(Date.UTC(2021, 2, 1 + index))));
}

function monthTitle(date: Date): string {
  return new Intl.DateTimeFormat(undefined, {month: 'long', year: 'numeric'}).format(date);
}

interface CalendarCell {
  iso: string;
  day: number;
  outside: boolean;
  disabled: boolean;
}

function monthCells(cursor: Date, min?: string, max?: string): CalendarCell[] {
  const first = new Date(cursor.getFullYear(), cursor.getMonth(), 1);
  const start = new Date(first);
  start.setDate(first.getDate() - ((first.getDay() + 6) % 7));
  return Array.from({length: 42}, (_, index) => {
    const date = new Date(start);
    date.setDate(start.getDate() + index);
    const iso = toISODate(date);
    return {
      iso,
      day: date.getDate(),
      outside: date.getMonth() !== cursor.getMonth(),
      disabled: Boolean((min && iso < min) || (max && iso > max)),
    };
  });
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
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const pickerPanelRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const typedDigits = useRef('');
  const [parts, setParts] = useState<DateInputParts>(() => datePartsFromISO(value, layout));
  const [activeSegment, setActiveSegment] = useState(0);
  const [replaceNext, setReplaceNext] = useState(true);
  const [focused, setFocused] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [viewMonth, setViewMonth] = useState(() => parseISODate(value) || new Date());
  const [pickerStyle, setPickerStyle] = useState<CSSProperties>({});
  const weekdays = useMemo(() => weekdayLabels(), []);
  const cells = useMemo(() => monthCells(viewMonth, min, max), [viewMonth, min, max]);
  const todayISO = toISODate(new Date());

  const {text, ranges} = formatDateInputParts(parts, layout);

  useEffect(() => {
    if (!pickerOpen) return;

    function onPointerDown(event: PointerEvent) {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (wrapperRef.current?.contains(target) || pickerPanelRef.current?.contains(target)) return;
      setPickerOpen(false);
    }

    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      setPickerOpen(false);
    }

    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [pickerOpen]);

  useLayoutEffect(() => {
    if (!pickerOpen || !wrapperRef.current) return;
    const anchor = wrapperRef.current.getBoundingClientRect();
    const panelHeight = pickerPanelRef.current?.offsetHeight ?? 280;
    const openUp = window.innerHeight - anchor.bottom < panelHeight + 12 && anchor.top > window.innerHeight - anchor.bottom;
    setPickerStyle({
      position: 'fixed',
      top: openUp ? undefined : anchor.bottom + 6,
      bottom: openUp ? window.innerHeight - anchor.top + 6 : undefined,
      right: Math.max(12, window.innerWidth - anchor.right),
      zIndex: 11000,
    });
  }, [pickerOpen, viewMonth]);

  useEffect(() => {
    setParts(datePartsFromISO(value, layout));
    const nextMonth = parseISODate(value);
    if (nextMonth && !pickerOpen) {
      setViewMonth(nextMonth);
    }
  }, [value, layout, pickerOpen]);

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

  function togglePicker() {
    if (disabled) return;
    setPickerOpen((open) => {
      if (open) return false;
      setViewMonth(parseISODate(value) || new Date());
      return true;
    });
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
    <div className="date-input" ref={wrapperRef}>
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
        className={`date-input-pick${pickerOpen ? ' is-open' : ''}`}
        disabled={disabled}
        aria-label={t('common.pickDate')}
        aria-expanded={pickerOpen}
        tabIndex={-1}
        onClick={togglePicker}
      >
        <Calendar size={16} aria-hidden="true" />
      </button>
      {pickerOpen && createPortal(
        <div
          ref={pickerPanelRef}
          className="date-picker glass panel"
          role="dialog"
          aria-label={t('common.pickDate')}
          style={pickerStyle}
        >
          <div className="date-picker-nav">
            <button
              type="button"
              className="btn btn-ghost btn-icon"
              onClick={() => setViewMonth((current) => addMonths(current, -1))}
              aria-label={t('common.previousMonth')}
            >
              <ChevronLeft size={16} aria-hidden="true" />
            </button>
            <span className="date-picker-month">{monthTitle(viewMonth)}</span>
            <button
              type="button"
              className="btn btn-ghost btn-icon"
              onClick={() => setViewMonth((current) => addMonths(current, 1))}
              aria-label={t('common.nextMonth')}
            >
              <ChevronRight size={16} aria-hidden="true" />
            </button>
          </div>
          <div className="date-picker-grid">
            {weekdays.map((label, index) => (
              <span key={`${label}-${index}`} className="date-picker-weekday">{label}</span>
            ))}
            {cells.map((cell) => (
              <button
                key={cell.iso}
                type="button"
                className={`date-picker-cell${cell.iso === value ? ' is-selected' : ''}${cell.iso === todayISO ? ' is-today' : ''}${cell.outside ? ' is-outside' : ''}`}
                disabled={cell.disabled}
                onClick={() => {
                  if (cell.disabled) return;
                  onChange(cell.iso);
                  setPickerOpen(false);
                }}
              >
                {cell.day}
              </button>
            ))}
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
});