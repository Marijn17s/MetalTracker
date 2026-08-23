import {translate} from '../i18n/translations';
import {WeightUnit} from '../types';

const GRAMS_PER_TROY_OUNCE = 31.1034768;
const GRAMS_PER_KILOGRAM = 1000;
const GRAMS_MATCH_TOLERANCE = 1e-6;

let activeIntlLocale: string | undefined;
let activeDateFormatPattern = '';
let activeTimeFormatPattern = '';

export function setFormatLocale(locale: string | undefined): void {
  activeIntlLocale = locale;
}

export function setDateFormatPattern(pattern: string): void {
  activeDateFormatPattern = pattern.trim();
}

export function setTimeFormatPattern(pattern: string): void {
  activeTimeFormatPattern = pattern.trim();
}

export function formatMoney(value: number, currency: string = 'EUR'): string {
  return new Intl.NumberFormat(activeIntlLocale, {
    style: 'currency',
    currency,
    maximumFractionDigits: 2,
  }).format(value || 0);
}

export function formatPercent(value: number): string {
  const sign = value > 0 ? '+' : '';
  return `${sign}${(value || 0).toFixed(2)}%`;
}

/** Share of a total (e.g. 57% of net) - no +/- prefix. */
export function formatSharePercent(value: number): string {
  return `${(value || 0).toFixed(2)}%`;
}

export function formatWeight(grams: number): string {
  return translate('common.weightGrams', {value: (grams || 0).toFixed(2)});
}

/** Infer the add-form unit from stored grams. */
export function formWeightUnitFromGrams(grams: number): WeightUnit {
  if (!Number.isFinite(grams) || grams <= 0) {
    return 'g';
  }

  const troyOunces = grams / GRAMS_PER_TROY_OUNCE;
  const roundedTroyOunces = Math.round(troyOunces * 10_000) / 10_000;
  if (Math.abs(roundedTroyOunces * GRAMS_PER_TROY_OUNCE - grams) <= GRAMS_MATCH_TOLERANCE) {
    return 'troy_oz';
  }

  const kilograms = grams / GRAMS_PER_KILOGRAM;
  if (Number.isInteger(kilograms) && kilograms > 0) {
    return 'kg';
  }

  return 'g';
}

export function formatFineWeight(grams: number): string {
  return translate('common.weightFine', {value: (grams || 0).toFixed(2)});
}

export function metalLabel(metal: string): string {
  if (metal === 'XAU') return translate('common.gold');
  if (metal === 'XAG') return translate('common.silver');
  return metal;
}

export function formLabel(form: string): string {
  if (form === 'coin') return translate('common.coin');
  if (form === 'bar') return translate('common.bar');
  return translate('common.other');
}

export function conditionChoices(currentCondition = ''): string[] {
  const choices = [
    translate('add.conditionBU'),
    translate('add.conditionProof'),
    translate('add.conditionUNC'),
    translate('add.conditionCirculated'),
  ];
  if (currentCondition && !choices.includes(currentCondition)) {
    return [...choices, currentCondition];
  }
  return choices;
}

export function profitClass(value: number): string {
  if (value > 0) return 'profit-positive';
  if (value < 0) return 'profit-negative';
  return 'profit-neutral';
}

export const SOFT_DELETED_RETENTION_DAYS = 30;

export function softDeletedDaysRemaining(deletedAt?: string, now = Date.now()): number | null {
  if (!deletedAt) {
    return null;
  }
  const deleted = new Date(deletedAt);
  if (Number.isNaN(deleted.getTime())) {
    return null;
  }
  const expiresAt = deleted.getTime() + SOFT_DELETED_RETENTION_DAYS * 24 * 60 * 60 * 1000;
  return Math.max(0, Math.ceil((expiresAt - now) / (24 * 60 * 60 * 1000)));
}

export function formatDate(value?: string): string {
  if (!value) return '-';
  const date = new Date(value.includes('T') ? value : `${value}T00:00:00`);
  if (Number.isNaN(date.getTime())) {
    return value.slice(0, 10);
  }
  if (activeDateFormatPattern) {
    return formatUsingPattern(date, activeDateFormatPattern);
  }
  return date.toLocaleDateString(activeIntlLocale);
}

export type DateField = 'day' | 'month' | 'year';

export interface DateInputSegment {
  field: DateField;
  maxDigits: number;
}

export interface DateInputLayout {
  segments: DateInputSegment[];
  separators: string[];
  prefix: string;
  suffix: string;
}

export interface DateInputParts {
  day: string;
  month: string;
  year: string;
}

const SEGMENT_PLACEHOLDERS: Record<DateField, string> = {
  day: 'dd',
  month: 'mm',
  year: 'yyyy',
};

export function getDateInputLayout(): DateInputLayout {
  return layoutFromPattern(activeDateFormatPattern || 'yyyy-MM-dd');
}

function layoutFromPattern(pattern: string): DateInputLayout {
  const fallback: DateInputLayout = {
    segments: [
      {field: 'year', maxDigits: 4},
      {field: 'month', maxDigits: 2},
      {field: 'day', maxDigits: 2},
    ],
    separators: ['-', '-'],
    prefix: '',
    suffix: '',
  };

  const segments: DateInputSegment[] = [];
  const separators: string[] = [];
  let prefix = '';
  let suffix = '';
  let pendingLiteral = '';

  for (let index = 0; index < pattern.length;) {
    if (pattern[index] === "'") {
      const closing = pattern.indexOf("'", index + 1);
      if (closing === -1) {
        pendingLiteral += pattern.slice(index + 1);
        break;
      }
      pendingLiteral += pattern.slice(index + 1, closing);
      index = closing + 1;
      continue;
    }

    const tokenMatch = pattern.slice(index).match(/^(d{1,2}|M{1,2}|L{1,2}|y{1,4}|Y{1,4})/);
    if (!tokenMatch || pattern.slice(index).match(/^(d{3}|M{3}|L{3})/)) {
      pendingLiteral += pattern[index];
      index++;
      continue;
    }

    const token = tokenMatch[0];
    const field: DateField = token[0] === 'd' ? 'day' : (token[0] === 'y' || token[0] === 'Y') ? 'year' : 'month';
    if (segments.some((segment) => segment.field === field)) {
      pendingLiteral += token;
      index += token.length;
      continue;
    }

    if (segments.length === 0) {
      prefix = pendingLiteral;
    } else {
      separators.push(pendingLiteral);
    }
    pendingLiteral = '';
    segments.push({
      field,
      maxDigits: field === 'year' ? (token.length === 2 ? 2 : 4) : 2,
    });
    index += token.length;
  }

  suffix = pendingLiteral;
  if (segments.length !== 3 || separators.length !== 2) {
    return fallback;
  }
  return {segments, separators, prefix, suffix};
}

export function datePartsFromISO(value: string, layout: DateInputLayout): DateInputParts {
  const isoMatch = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!isoMatch) {
    return {day: '', month: '', year: ''};
  }
  const yearSegment = layout.segments.find((segment) => segment.field === 'year');
  return {
    day: isoMatch[3],
    month: isoMatch[2],
    year: yearSegment?.maxDigits === 2 ? isoMatch[1].slice(-2) : isoMatch[1],
  };
}

export function isoFromDateParts(parts: DateInputParts): string {
  return calendarISO(Number(parts.year), Number(parts.month), Number(parts.day));
}

/** Segment text plus the caret range of each segment, for selection handling. */
export function formatDateInputParts(
  parts: DateInputParts,
  layout: DateInputLayout,
): {text: string; ranges: Array<{start: number; end: number}>} {
  let text = layout.prefix;
  const ranges: Array<{start: number; end: number}> = [];
  layout.segments.forEach((segment, index) => {
    const raw = parts[segment.field];
    const display = raw
      ? raw.padStart(segment.maxDigits, '0').slice(-segment.maxDigits)
      : SEGMENT_PLACEHOLDERS[segment.field].slice(0, segment.maxDigits);
    ranges.push({start: text.length, end: text.length + display.length});
    text += display;
    if (index < layout.separators.length) {
      text += layout.separators[index];
    }
  });
  text += layout.suffix;
  return {text, ranges};
}

/** Parse pasted text in the OS order (or ISO) into `yyyy-mm-dd`; empty if invalid. */
export function parseDateInput(text: string, layout: DateInputLayout): string {
  const trimmed = text.trim();
  if (!trimmed) return '';

  const isoMatch = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (isoMatch) {
    return calendarISO(Number(isoMatch[1]), Number(isoMatch[2]), Number(isoMatch[3]));
  }

  const values: Record<DateField, number> = {day: 0, month: 0, year: 0};
  const numbers = trimmed.match(/\d+/g) || [];

  if (numbers.length === 1) {
    const digits = numbers[0];
    const width = layout.segments.reduce((total, segment) => total + segment.maxDigits, 0);
    if (digits.length !== width) return '';
    let offset = 0;
    for (const segment of layout.segments) {
      values[segment.field] = Number(digits.slice(offset, offset + segment.maxDigits));
      offset += segment.maxDigits;
    }
  } else if (numbers.length >= layout.segments.length) {
    layout.segments.forEach((segment, index) => {
      values[segment.field] = Number(numbers[index]);
    });
  } else {
    return '';
  }

  return calendarISO(values.year, values.month, values.day);
}

function calendarISO(year: number, month: number, day: number): string {
  const fullYear = year < 100 ? year + 2000 : year;
  if (
    !Number.isInteger(fullYear)
    || !Number.isInteger(month)
    || !Number.isInteger(day)
    || month < 1
    || month > 12
    || day < 1
    || day > 31
    || fullYear < 1000
    || fullYear > 9999
  ) {
    return '';
  }
  const date = new Date(fullYear, month - 1, day);
  if (date.getFullYear() !== fullYear || date.getMonth() !== month - 1 || date.getDate() !== day) {
    return '';
  }
  return `${String(fullYear).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function formatDateTime(value?: string): string {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }
  let time: string;
  if (activeTimeFormatPattern) {
    time = formatUsingPattern(date, activeTimeFormatPattern);
  } else {
    time = date.toLocaleTimeString(activeIntlLocale, {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  }
  return `${formatDate(value)}, ${time}`;
}

function formatUsingPattern(date: Date, pattern: string): string {
  let result = '';
  for (let index = 0; index < pattern.length;) {
    if (pattern[index] === "'") {
      const literalEnd = pattern.indexOf("'", index + 1);
      if (literalEnd === -1) {
        result += pattern.slice(index + 1);
        break;
      }
      result += pattern.slice(index + 1, literalEnd);
      index = literalEnd + 1;
      continue;
    }

    const tokenMatch = pattern.slice(index).match(
      /^(d{1,4}|M{1,4}|L{1,4}|y{1,4}|Y{1,4}|H{1,2}|h{1,2}|m{1,2}|s{1,2}|a+|t+)/,
    );
    if (!tokenMatch) {
      result += pattern[index];
      index++;
      continue;
    }

    const token = tokenMatch[0];
    if (token[0] === 'd') {
      if (token.length <= 2) {
        const day = String(date.getDate());
        result += token.length === 2 ? day.padStart(2, '0') : day;
      } else {
        result += date.toLocaleDateString(activeIntlLocale, {
          weekday: token.length === 3 ? 'short' : 'long',
        });
      }
    } else if (token[0] === 'M' || token[0] === 'L') {
      if (token.length <= 2) {
        const month = String(date.getMonth() + 1);
        result += token.length === 2 ? month.padStart(2, '0') : month;
      } else {
        result += date.toLocaleDateString(activeIntlLocale, {
          month: token.length === 3 ? 'short' : 'long',
        });
      }
    } else if (token[0] === 'H') {
      const hours = String(date.getHours());
      result += token.length === 2 ? hours.padStart(2, '0') : hours;
    } else if (token[0] === 'h') {
      const hour12 = date.getHours() % 12 || 12;
      result += token.length === 2 ? String(hour12).padStart(2, '0') : String(hour12);
    } else if (token[0] === 'm') {
      const minutes = String(date.getMinutes());
      result += token.length === 2 ? minutes.padStart(2, '0') : minutes;
    } else if (token[0] === 's') {
      const seconds = String(date.getSeconds());
      result += token.length === 2 ? seconds.padStart(2, '0') : seconds;
    } else if (token[0] === 'a' || token[0] === 't') {
      result += date.getHours() >= 12 ? 'PM' : 'AM';
    } else {
      const year = String(date.getFullYear());
      result += token.length === 2 ? year.slice(-2) : year;
    }
    index += token.length;
  }
  return result;
}

export function todayISO(): string {
  return new Date().toISOString().slice(0, 10);
}

export function convertSpotPrice(pricePerKg: number, unit: 'g' | 'troy_oz' | 'kilogram' | string): number {
  const price = pricePerKg || 0;
  if (unit === 'kilogram') {
    return price;
  }
  if (unit === 'g') {
    return price / GRAMS_PER_KILOGRAM;
  }
  return price * (GRAMS_PER_TROY_OUNCE / GRAMS_PER_KILOGRAM);
}

export function spotUnitLabel(unit: 'g' | 'troy_oz' | 'kilogram' | string): string {
  if (unit === 'kilogram') return translate('common.unitKg');
  if (unit === 'g') return translate('common.unitG');
  return translate('common.unitTroyOz');
}

export function costPerSpotUnit(
  costPerKgFine: number,
  unit: 'g' | 'troy_oz' | 'kilogram' | string,
): number {
  return convertSpotPrice(costPerKgFine || 0, unit);
}

export function normalizePurity(purity: number): number {
  if (purity <= 0) return 1;
  if (purity > 1 && purity <= 100) return purity / 100;
  if (purity > 100) return purity / 1000;
  return purity;
}

/** Stored purity (fraction, percent, or parts per thousand) as a 0-100 percentage. */
export function storedPurityToPercent(purity: number): number {
  if (!Number.isFinite(purity) || purity <= 0) return 0;
  return Math.round(normalizePurity(purity) * 1_000_000) / 10_000;
}

/** User-entered percentage back to parts per thousand for API/storage. */
export function percentToPartsPerThousand(percent: number): number {
  return Math.round(percent * 1000) / 100;
}

export function formatPurityPercent(purity: number): string {
  return `${new Intl.NumberFormat(activeIntlLocale, {
    minimumFractionDigits: 0,
    maximumFractionDigits: 4,
  }).format(storedPurityToPercent(purity))}%`;
}

export function isValidPurityPercent(percent: number): boolean {
  return Number.isFinite(percent) && percent > 0 && percent <= 100;
}

export function isUnusualPurity(purity: number): boolean {
  const normalized = normalizePurity(purity);
  if (normalized <= 0 || normalized > 1) return true;
  if (normalized >= 0.999) return false;
  const commonValues = [0.995, 0.99, 0.925, 0.9, 0.835, 0.8];
  return !commonValues.some((value) => Math.abs(normalized - value) < 0.001);
}

export function isUnusualPurityPercent(percent: number): boolean {
  if (!isValidPurityPercent(percent)) return false;
  return isUnusualPurity(percentToPartsPerThousand(percent));
}

/** Number-input state that can be cleared instead of snapping back to 0. */
export type NumericInputValue = number | '';

export function numericInputValue(value: string): NumericInputValue {
  return value === '' ? '' : Number(value);
}