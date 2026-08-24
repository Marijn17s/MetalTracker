import {useLocale} from '../i18n/LocaleContext';
import {monthsAgoISO, todayISO, yearStartISO} from '../utils/chart';
import {DateInput} from './DateInput';

export type RangePreset = '1m' | '3m' | '6m' | 'ytd' | '12m' | 'custom';

export const dashboardRangePresets: RangePreset[] = ['1m', '3m', '6m', 'ytd', '12m', 'custom'];
export const monthlyRangePresets: RangePreset[] = ['3m', '6m', '12m', 'custom'];

interface DateRangeControlsProps {
  preset: RangePreset;
  fromDate: string;
  toDate: string;
  onPresetChange: (preset: RangePreset) => void;
  onFromChange: (value: string) => void;
  onToChange: (value: string) => void;
  presets?: RangePreset[];
}

export function resolvePresetRange(preset: RangePreset): {fromDate: string; toDate: string} {
  if (preset === '1m') return {fromDate: monthsAgoISO(1), toDate: todayISO()};
  if (preset === '3m') return {fromDate: monthsAgoISO(3), toDate: todayISO()};
  if (preset === '6m') return {fromDate: monthsAgoISO(6), toDate: todayISO()};
  if (preset === 'ytd') return {fromDate: yearStartISO(), toDate: todayISO()};
  if (preset === '12m') return {fromDate: monthsAgoISO(12), toDate: todayISO()};
  return {fromDate: monthsAgoISO(12), toDate: todayISO()};
}

export function DateRangeControls({
  preset,
  fromDate,
  toDate,
  onPresetChange,
  onFromChange,
  onToChange,
  presets = monthlyRangePresets,
}: DateRangeControlsProps) {
  const {t} = useLocale();

  return (
    <div className="range-controls">
      <div className="range-presets">
        {presets.map((item) => (
          <button
            key={item}
            type="button"
            className={`range-chip ${preset === item ? 'active' : ''}`}
            onClick={() => onPresetChange(item)}
          >
            {item === 'custom' ? t('range.custom') : item === 'ytd' ? t('range.ytd') : item.toUpperCase()}
          </button>
        ))}
      </div>
      {preset === 'custom' && (
        <div className="range-dates">
          <label>
            {t('range.from')}
            <DateInput value={fromDate} onChange={onFromChange} />
          </label>
          <label>
            {t('range.to')}
            <DateInput value={toDate} onChange={onToChange} />
          </label>
        </div>
      )}
    </div>
  );
}
