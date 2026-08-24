import {useEffect, useMemo, useState} from 'react';
import {GetHoldingsFilterOptions, ListGroupedHoldings} from '../../wailsjs/go/main/App';
import {Button} from '../components/Button';
import {EmptyState} from '../components/EmptyState';
import {InventoryToolbar, SortDirection} from '../components/InventoryToolbar';
import {PriceStatusBanner} from '../components/PriceStatusBanner';
import {RowSkeletonList} from '../components/Skeleton';
import {useLocale} from '../i18n/LocaleContext';
import {Form, GroupedHolding, MetalSymbol} from '../types';
import {formatAppError} from '../utils/errors';
import {
  formatMoney,
  formatPercent,
  formatWeight,
  formLabel,
  metalLabel,
  profitClass,
} from '../utils/format';

interface HoldingsProps {
  onOpenGroup: (productKey: string) => void;
  onAdd?: () => void;
}

interface FilterOptions {
  brands: string[];
  locations: string[];
  weights: number[];
}

type SortKey = 'profitPct' | 'profit' | 'value' | 'fineWeight' | 'name' | 'heldCount';

function groupDisplayName(group: GroupedHolding): string {
  return group.productName || `${group.metal} ${group.form}`;
}

function compareGroups(
  left: GroupedHolding,
  right: GroupedHolding,
  sortBy: SortKey,
  sortDirection: SortDirection,
): number {
  let comparison = 0;
  switch (sortBy) {
    case 'profitPct':
      comparison = (left.totalProfitPct || 0) - (right.totalProfitPct || 0);
      break;
    case 'profit':
      comparison = (left.totalProfit || 0) - (right.totalProfit || 0);
      break;
    case 'value':
      comparison = (left.totalCurrentWorth || 0) - (right.totalCurrentWorth || 0);
      break;
    case 'fineWeight':
      comparison = (left.totalFineWeightGrams || 0) - (right.totalFineWeightGrams || 0);
      break;
    case 'heldCount':
      comparison = (left.heldCount || 0) - (right.heldCount || 0);
      break;
    case 'name':
      comparison = groupDisplayName(left).localeCompare(groupDisplayName(right), undefined, {
        sensitivity: 'base',
      });
      break;
  }
  if (comparison === 0) {
    comparison = left.productKey.localeCompare(right.productKey);
  }
  return sortDirection === 'asc' ? comparison : -comparison;
}

export function Holdings({onOpenGroup, onAdd}: HoldingsProps) {
  const {t} = useLocale();
  const [search, setSearch] = useState('');
  const [metals, setMetals] = useState<MetalSymbol[]>([]);
  const [forms, setForms] = useState<Form[]>([]);
  const [brands, setBrands] = useState<string[]>([]);
  const [locations, setLocations] = useState<string[]>([]);
  const [weights, setWeights] = useState<number[]>([]);
  const [sortBy, setSortBy] = useState<SortKey>('profitPct');
  const [sortDirection, setSortDirection] = useState<SortDirection>('desc');
  const [options, setOptions] = useState<FilterOptions>({brands: [], locations: [], weights: []});
  const [groups, setGroups] = useState<GroupedHolding[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  const activeFilterCount = metals.length + forms.length + brands.length + locations.length + weights.length;
  const sortOptions = [
    {value: 'profitPct' as const, label: t('holdings.sortProfitPct')},
    {value: 'profit' as const, label: t('holdings.sortProfit')},
    {value: 'value' as const, label: t('holdings.sortValue')},
    {value: 'fineWeight' as const, label: t('holdings.sortFineWeight')},
    {value: 'name' as const, label: t('holdings.sortName')},
    {value: 'heldCount' as const, label: t('holdings.sortHeldCount')},
  ];

  useEffect(() => {
    GetHoldingsFilterOptions({
      search: '',
      metals,
      forms,
      brands: [],
      locations: [],
      weights: [],
    } as never)
      .then((result) => {
        const nextBrands = result.brands || [];
        const nextLocations = result.locations || [];
        const nextWeights = result.weights || [];
        setOptions({
          brands: nextBrands,
          locations: nextLocations,
          weights: nextWeights,
        });
        setBrands((current) => current.filter((brand) => nextBrands.includes(brand)));
        setLocations((current) => current.filter((location) => nextLocations.includes(location)));
        setWeights((current) => current.filter((weight) => nextWeights.includes(weight)));
      })
      .catch((err) => setError(formatAppError(err)));
  }, [metals, forms]);

  useEffect(() => {
    const handle = window.setTimeout(() => {
      setLoading(true);
      ListGroupedHoldings({
        search,
        metals,
        forms,
        brands,
        locations,
        weights,
      } as never)
        .then((result) => setGroups((result || []) as GroupedHolding[]))
        .catch((err) => setError(formatAppError(err)))
        .finally(() => setLoading(false));
    }, 200);
    return () => window.clearTimeout(handle);
  }, [search, metals, forms, brands, locations, weights]);

  const anyApproximate = groups.some((group) => group.valuationApproximate);

  const sortedGroups = useMemo(
    () => [...groups].sort((left, right) => compareGroups(left, right, sortBy, sortDirection)),
    [groups, sortBy, sortDirection],
  );

  const emptyMessage = useMemo(() => {
    if (search || activeFilterCount > 0) {
      return {
        title: t('holdings.noMatchTitle'),
        body: t('holdings.noMatchBody'),
      };
    }
    return {
      title: t('holdings.emptyTitle'),
      body: t('holdings.emptyBody'),
    };
  }, [search, activeFilterCount, t]);

  function clearFilters() {
    setSearch('');
    setMetals([]);
    setForms([]);
    setBrands([]);
    setLocations([]);
    setWeights([]);
  }

  return (
    <div className="page-stack">
      <header className="page-header">
        <div>
          <p className="eyebrow">{t('holdings.eyebrow')}</p>
          <h1>{t('holdings.title')}</h1>
        </div>
      </header>

      <InventoryToolbar
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder={t('holdings.search')}
        metals={metals}
        onMetalsChange={setMetals}
        forms={forms}
        onFormsChange={setForms}
        brands={brands}
        onBrandsChange={setBrands}
        brandOptions={options.brands}
        locations={locations}
        onLocationsChange={setLocations}
        locationOptions={options.locations}
        weights={weights}
        onWeightsChange={setWeights}
        weightOptions={options.weights}
        sortBy={sortBy}
        onSortByChange={setSortBy}
        sortDirection={sortDirection}
        onSortDirectionChange={setSortDirection}
        sortOptions={sortOptions}
        resultCountLabel={t('holdings.groupCount', {count: groups.length})}
        onClear={clearFilters}
      />

      {error && <p className="error-text">{error}</p>}
      {anyApproximate && (
        <PriceStatusBanner valuationApproximate quoteIsPartial={false} quoteIsStale={false} />
      )}
      {loading && <RowSkeletonList />}

      {!loading && sortedGroups.length === 0 && (
        <EmptyState
          title={emptyMessage.title}
          body={emptyMessage.body}
          icon={
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path fill="currentColor" d="M4 7h16v2H4V7zm0 4h16v2H4v-2zm0 4h10v2H4v-2z" />
            </svg>
          }
          action={
            onAdd && !search && activeFilterCount === 0 ? (
              <div className="button-row">
                <Button variant="primary" onClick={onAdd}>
                  {t('dashboard.ctaAdd')}
                </Button>
              </div>
            ) : undefined
          }
        />
      )}

      <div className="holdings-list">
        {sortedGroups.map((group) => {
          const moneyCurrency = group.displayCurrency || group.currency || 'EUR';
          return (
            <button
              key={group.productKey}
              type="button"
              className="glass panel holding-row"
              onClick={() => onOpenGroup(group.productKey)}
            >
              <div>
                <h3>
                  {group.productName || `${metalLabel(group.metal)} ${formLabel(group.form)}`}
                </h3>
                <p className="muted">
                  {metalLabel(group.metal)} - {formLabel(group.form)} -{' '}
                  {t('holdings.unitAndTotalWeight', {
                    count: group.heldCount,
                    unitWeight: formatWeight(group.weightGrams || 0),
                    totalWeight: formatWeight(group.totalWeightGrams || 0),
                  })}{' '}
                  - {group.brand || t('holdings.unknownBrand')} - {t('holdings.heldCount', {count: group.heldCount})}
                </p>
              </div>
              <div className="holding-metrics">
                <strong>{formatMoney(group.totalCurrentWorth, moneyCurrency)}</strong>
                <span className={profitClass(group.totalProfit)}>
                  {formatMoney(group.totalProfit, moneyCurrency)} ({formatPercent(group.totalProfitPct)})
                </span>
                <span className="muted small">
                  {t('holdings.unrealized', {amount: formatMoney(group.totalUnrealizedProfit || 0, moneyCurrency)})}
                </span>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
