import {formatDate, formatMoney} from './format';

export function formatChartCurrency(value: number, currency: string): string {
  return new Intl.NumberFormat(undefined, {
    style: 'currency',
    currency,
    maximumFractionDigits: 0,
    minimumFractionDigits: 0,
  }).format(value || 0);
}

function parseChartDate(value: string | number): {text: string; parsed: Date} | null {
  const text = String(value);
  const parsed = text.length === 7
    ? new Date(`${text}-01T00:00:00`)
    : new Date(text.includes('T') ? text : `${text}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) {
    return null;
  }
  return {text, parsed};
}

/** Compact axis labels (e.g. Oct '25) - full detail stays in tooltips. */
export function formatChartAxisDate(value: string | number): string {
  const parsed = parseChartDate(value);
  if (!parsed) {
    return String(value);
  }
  const month = parsed.parsed.toLocaleString(undefined, {month: 'short'});
  const year = String(parsed.parsed.getFullYear()).slice(-2);
  return `${month} '${year}`;
}

export function chartAxisDateFormatter(
  spanDays: number,
  rangeEndYear?: number,
): (value: string | number) => string {
  return (value) => {
    const parsed = parseChartDate(value);
    if (!parsed) {
      return String(value);
    }
    const date = parsed.parsed;
    if (spanDays > 365 * 5) {
      return String(date.getFullYear());
    }
    if (spanDays > 366) {
      const month = date.toLocaleString(undefined, {month: 'short'});
      const year = String(date.getFullYear()).slice(-2);
      return `${month} '${year}`;
    }
    const day = String(date.getDate());
    const month = date.toLocaleString(undefined, {month: 'short'});
    if (rangeEndYear !== undefined && date.getFullYear() !== rangeEndYear) {
      return `${day} ${month} '${String(date.getFullYear()).slice(-2)}`;
    }
    return `${day} ${month}`;
  };
}

export function formatChartTooltipLabel(value: string | number): string {
  const parsed = parseChartDate(value);
  if (!parsed) {
    return String(value);
  }
  if (parsed.text.length === 7) {
    return parsed.parsed.toLocaleString(undefined, {month: 'long', year: 'numeric'});
  }
  return formatDate(parsed.text);
}

export function chartTooltipFormatter(currency: string) {
  return (value: unknown) => {
    const numeric = Array.isArray(value) ? Number(value[0]) : Number(value);
    return formatMoney(Number.isFinite(numeric) ? numeric : 0, currency);
  };
}

export interface ChartValueAxis {
  domain: [number, number] | ['auto', 'auto'];
  ticks?: number[];
  /** Recharts widens a domain to fit stray data unless overflow is allowed. */
  allowDataOverflow: boolean;
}

/** Rounds a rough gridline spacing up to a readable 1/2/2.5/5/10 multiple. */
function niceStep(rough: number): number {
  if (!Number.isFinite(rough) || rough <= 0) {
    return 1;
  }
  const magnitude = Math.pow(10, Math.floor(Math.log10(rough)));
  const normalized = rough / magnitude;
  if (normalized <= 1) return magnitude;
  if (normalized <= 2) return 2 * magnitude;
  if (normalized <= 2.5) return 2.5 * magnitude;
  if (normalized <= 5) return 5 * magnitude;
  return 10 * magnitude;
}

/**
 * Fits the value axis to the visible lines so small moves use the plot height.
 * Series that never leave zero are ignored, otherwise they pin the floor at zero
 * and flatten everything else.
 */
export function chartValueAxis(series: number[][]): ChartValueAxis {
  const meaningful = series.filter((values) => (
    values.some((value) => Number.isFinite(value) && value !== 0)
  ));
  const source = meaningful.length > 0 ? meaningful : series;
  const values = source.flat().filter((value) => Number.isFinite(value));
  if (values.length === 0) {
    return {domain: ['auto', 'auto'], allowDataOverflow: false};
  }

  const dataMin = Math.min(...values);
  const dataMax = Math.max(...values);
  const span = dataMax - dataMin;
  const fallbackPadding = Math.max(Math.abs(dataMax) * 0.05, 1);

  // Trim harder below the data than above it: headroom on top reads as normal,
  // an empty band underneath just wastes vertical space.
  const rawLower = span === 0 ? dataMin - fallbackPadding : dataMin - span * 0.12;
  const rawUpper = span === 0 ? dataMax + fallbackPadding : dataMax + span * 0.04;

  const step = niceStep((rawUpper - rawLower) / 4);
  let lower = Math.floor(rawLower / step) * step;
  const upper = Math.ceil(rawUpper / step) * step;
  if (dataMin >= 0) {
    lower = Math.max(0, lower);
  }
  if (lower >= upper) {
    return {domain: ['auto', 'auto'], allowDataOverflow: false};
  }

  const ticks: number[] = [];
  for (let tick = lower; tick <= upper + step / 2; tick += step) {
    ticks.push(Math.round(tick * 1000) / 1000);
  }
  return {domain: [lower, upper], ticks, allowDataOverflow: true};
}

export function chartSpanDays(fromDate: string, toDate: string): number {
  const from = new Date(`${fromDate}T00:00:00`);
  const to = new Date(`${toDate}T00:00:00`);
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) {
    return 0;
  }
  return Math.max(0, Math.round((to.getTime() - from.getTime()) / 86_400_000));
}

function formatLocalISO(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function monthsAgoISO(months: number): string {
  const today = new Date();
  const year = today.getFullYear();
  const month = today.getMonth();
  const day = today.getDate();
  const target = new Date(year, month - months, 1);
  const lastDayOfMonth = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
  target.setDate(Math.min(day, lastDayOfMonth));
  return formatLocalISO(target);
}

export function todayISO(): string {
  return formatLocalISO(new Date());
}

export function yearStartISO(): string {
  const today = new Date();
  return formatLocalISO(new Date(today.getFullYear(), 0, 1));
}
