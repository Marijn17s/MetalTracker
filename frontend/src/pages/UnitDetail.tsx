import {FormEvent, useEffect, useState} from 'react';
import {
  DeleteHoldingUnit,
  GetSettings,
  GetUnit,
  ListUnitsInGroup,
  SellUnit,
} from '../../wailsjs/go/main/App';
import {AttachmentsPanel} from '../components/AttachmentsPanel';
import {Button} from '../components/Button';
import {ConfirmDialog} from '../components/ConfirmDialog';
import {DateInput} from '../components/DateInput';
import {Modal} from '../components/Modal';
import {PriceStatusBanner} from '../components/PriceStatusBanner';
import {StatSkeletonGrid} from '../components/Skeleton';
import {useLocale} from '../i18n/LocaleContext';
import {
  AddInvestmentPrefill,
  Currency,
  SpotPriceUnit,
  UnitValuation,
} from '../types';
import {formatAppError} from '../utils/errors';
import {
  costPerSpotUnit,
  formatDate,
  formatFineWeight,
  formatMoney,
  formatPercent,
  formatPurityPercent,
  formatWeight,
  formLabel,
  isUnusualPurity,
  metalLabel,
  NumericInputValue,
  numericInputValue,
  profitClass,
  spotUnitLabel,
  storedPurityToPercent,
  todayISO,
} from '../utils/format';

interface UnitDetailProps {
  unitId: string;
  onBack: () => void;
  onChanged: () => void;
  onDeleted: (unitId: string, groupBecameEmpty: boolean) => void;
  onAddMore: (prefill: AddInvestmentPrefill) => void;
  onEdit: () => void;
}

export function UnitDetail({unitId, onBack, onChanged, onDeleted, onAddMore, onEdit}: UnitDetailProps) {
  const {t} = useLocale();
  const [unit, setUnit] = useState<UnitValuation | null>(null);
  const [error, setError] = useState('');
  const [showSell, setShowSell] = useState(false);
  const [showDelete, setShowDelete] = useState(false);
  const [soldAt, setSoldAt] = useState(todayISO());
  const [salePrice, setSalePrice] = useState<NumericInputValue>(0);
  const [busy, setBusy] = useState(false);
  const [spotPriceUnit, setSpotPriceUnit] = useState<SpotPriceUnit>('kilogram');
  const [saleTouched, setSaleTouched] = useState(false);

  function load() {
    GetUnit(unitId)
      .then((result) => {
        const valuation = result as UnitValuation;
        setUnit(valuation);
        setSalePrice(valuation.currentSpotWorth || valuation.purchasePrice);
      })
      .catch((err) => setError(formatAppError(err)));
  }

  useEffect(() => {
    load();
    GetSettings()
      .then((settings) => setSpotPriceUnit((settings.spotPriceUnit as SpotPriceUnit) || 'kilogram'))
      .catch(() => undefined);
  }, [unitId]);

  async function handleSell(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await SellUnit({
        unitId,
        soldAt,
        salePrice: Number(salePrice),
      } as never);
      setShowSell(false);
      onChanged();
      load();
    } catch (err) {
      setError(formatAppError(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete() {
    setBusy(true);
    setError('');
    try {
      await DeleteHoldingUnit(unitId);
      setShowDelete(false);
      let groupBecameEmpty = false;
      if (unit?.productKey) {
        const remaining = (await ListUnitsInGroup(unit.productKey) || []) as UnitValuation[];
        groupBecameEmpty = remaining.length === 0;
      }
      onDeleted(unitId, groupBecameEmpty);
    } catch (err) {
      setError(formatAppError(err));
      setBusy(false);
    }
  }

  if (!unit) {
    return (
      <div className="page-stack">
        <StatSkeletonGrid />
        <div className="skeleton skeleton-chart glass panel" />
      </div>
    );
  }

  const currency = (unit.displayCurrency || unit.currency) as Currency;
  const purchaseCurrency = unit.currency as Currency;
  const unitLabel = spotUnitLabel(spotPriceUnit);
  const breakEven = unit.breakEvenSpotPerKg
    ? costPerSpotUnit(unit.breakEvenSpotPerKg, spotPriceUnit)
    : 0;

  return (
    <div className="page-stack">
      <header className="page-header detail-header">
        <div>
          <Button variant="ghost" className="back-btn" onClick={onBack}>{t('unit.back')}</Button>
          <p className="eyebrow">{t('unit.eyebrow')}</p>
          <h1>{unit.productName || `${metalLabel(unit.metal)} ${formLabel(unit.form)}`}</h1>
          <p className="muted">
            {metalLabel(unit.metal)} - {formLabel(unit.form)} - {formatWeight(unit.weightGrams)} -{' '}
            {formatFineWeight(unit.fineWeightGrams || 0)} - {unit.brand || t('common.unknownBrand')}
            {unit.condition ? ` - ${unit.condition}` : ''}
            {unit.mintageYear ? ` - ${unit.mintageYear}` : ''}
            {unit.storageLocation ? ` - ${unit.storageLocation}` : ''}
          </p>
        </div>
        <div className="header-actions">
          <Button
            variant="secondary"
            onClick={() => onAddMore({
              metal: unit.metal,
              form: unit.form,
              weightGrams: unit.weightGrams,
              purity: storedPurityToPercent(unit.purity),
              brand: unit.brand || '',
              productName: unit.productName || '',
              condition: unit.condition || '',
              mintageYear: unit.mintageYear || 0,
            })}
          >
            {t('unit.addMore')}
          </Button>
          <Button variant="ghost" onClick={onEdit}>
            {t('unit.edit')}
          </Button>
          <Button variant="dangerQuiet" onClick={() => setShowDelete(true)}>
            {t('unit.delete')}
          </Button>
          {unit.status === 'held' && (
            <Button variant="primary" onClick={() => setShowSell(true)}>
              {t('unit.markSold')}
            </Button>
          )}
        </div>
      </header>

      {unit.valuationApproximate && <PriceStatusBanner valuationApproximate />}

      <section className="stat-grid">
        <article className="glass panel stat-card">
          <p className="muted">{t('unit.purchasePrice')} ({currency})</p>
          <strong>{unit.isGift ? t('unit.gift') : formatMoney(unit.purchasePrice, currency)}</strong>
        </article>
        <article className="glass panel stat-card">
          <p className="muted">{t('unit.spotAtPurchase')}</p>
          <strong>{formatMoney(unit.spotWorthAtPurchase, currency)}</strong>
        </article>
        <article className="glass panel stat-card">
          <p className="muted">{unit.isRealized ? t('unit.salePrice') : t('unit.currentWorth')}</p>
          <strong>{formatMoney(unit.currentSpotWorth, currency)}</strong>
        </article>
        <article className="glass panel stat-card">
          <p className="muted">{unit.isRealized ? t('unit.realizedPnl') : t('unit.unrealizedPnl')}</p>
          <strong className={profitClass(unit.totalProfit)}>
            {formatMoney(unit.totalProfit, currency)} ({formatPercent(unit.totalProfitPct)})
          </strong>
        </article>
      </section>

      <section className="glass panel">
        <h2>{t('unit.details')}</h2>
        <dl className="detail-list">
          <div><dt>{t('unit.purchased')}</dt><dd>{formatDate(unit.purchasedAt)}</dd></div>
          <div>
            <dt>{t('unit.status')}</dt>
            <dd>
              {unit.status === 'sold' ? t('unit.statusSold') : t('unit.statusHeld')}
              {unit.isGift ? ` · ${t('unit.gift')}` : ''}
            </dd>
          </div>
          <div><dt>{t('unit.fineWeight')}</dt><dd>{formatFineWeight(unit.fineWeightGrams || 0)}</dd></div>
          {unit.soldAt && <div><dt>{t('unit.sold')}</dt><dd>{formatDate(unit.soldAt)}</dd></div>}
          {unit.salePrice != null && (
            <div><dt>{t('unit.salePrice')}</dt><dd>{formatMoney(unit.salePrice, currency)}</dd></div>
          )}
          <div><dt>{t('unit.premiumPaid')}</dt><dd>{formatMoney(unit.premiumPaid, currency)}</dd></div>
          <div><dt>{t('unit.metalDelta')}</dt><dd className={profitClass(unit.metalDelta)}>{formatMoney(unit.metalDelta, currency)}</dd></div>
          <div><dt>{t('unit.purchaseCurrency')}</dt><dd>{purchaseCurrency}</dd></div>
          {unit.fxRateToDisplay ? (
            <div><dt>{t('unit.fxToDisplay')}</dt><dd>{unit.fxRateToDisplay.toFixed(6)} {purchaseCurrency}/{currency}</dd></div>
          ) : null}
          <div><dt>{t('unit.dealer')}</dt><dd>{unit.dealer || t('common.emDash')}</dd></div>
          <div><dt>{t('unit.storage')}</dt><dd>{unit.storageLocation || t('common.emDash')}</dd></div>
          <div><dt>{t('unit.condition')}</dt><dd>{unit.condition || t('common.emDash')}</dd></div>
          <div><dt>{t('unit.mintageYear')}</dt><dd>{unit.mintageYear || t('common.emDash')}</dd></div>
          <div><dt>{t('unit.daysHeld')}</dt><dd>{unit.daysHeld || t('common.emDash')}</dd></div>
          <div>
            <dt>{t('unit.annualized')}</dt>
            <dd className={profitClass(unit.annualizedReturnPct || 0)}>
              {unit.daysHeld ? formatPercent(unit.annualizedReturnPct || 0) : t('common.emDash')}
              {unit.isRealized ? ` ${t('unit.realizedSuffix')}` : ` ${t('unit.unrealizedSuffix')}`}
            </dd>
          </div>
          {unit.status === 'held' && (
            <div>
              <dt>{t('unit.breakEven')}</dt>
              <dd>{formatMoney(breakEven, currency)} / {unitLabel}</dd>
            </div>
          )}
          <div><dt>{t('unit.notes')}</dt><dd>{unit.notes || t('common.emDash')}</dd></div>
          <div>
            <dt>{t('add.purity')}</dt>
            <dd>{formatPurityPercent(unit.purity)}{isUnusualPurity(unit.purity) ? ` ${t('unit.unusual')}` : ''}</dd>
          </div>
        </dl>
      </section>

      <AttachmentsPanel
        ownerType="unit"
        ownerId={unit.id}
        kind="photo"
        title={t('unit.photos')}
        emptyLabel={t('unit.noPhotos')}
        addLabel={t('unit.addPhoto')}
      />
      <AttachmentsPanel
        ownerType="investment"
        ownerId={unit.investmentId}
        kind="receipt"
        title={t('unit.receipts')}
        emptyLabel={t('unit.noReceipts')}
        addLabel={t('unit.addReceipt')}
      />

      {error && <p className="error-text">{error}</p>}

      {showSell && (
        <Modal onClose={() => setShowSell(false)} dirty={saleTouched}>
          <form onSubmit={handleSell}>
            <Modal.Header title={t('unit.sellTitle')} description={t('unit.sellBody')} />
            <label>
              {t('unit.saleDate')}
              <DateInput value={soldAt} onChange={(next) => {
                setSoldAt(next);
                setSaleTouched(true);
              }} required />
            </label>
            <label>
              {t('unit.salePrice')} ({purchaseCurrency})
              <input
                type="number"
                min="0"
                step="any"
                value={salePrice}
                onChange={(event) => {
                  setSalePrice(numericInputValue(event.target.value));
                  setSaleTouched(true);
                }}
                onBlur={() => setSaleTouched(true)}
                required
                aria-invalid={saleTouched && (salePrice === '' || Number(salePrice) < 0)}
              />
              {saleTouched && (salePrice === '' || Number(salePrice) < 0) && (
                <span className="field-warning">{t('add.invalidAmount')}</span>
              )}
            </label>
            <Modal.Footer>
              <Button variant="ghost" onClick={() => setShowSell(false)}>{t('common.cancel')}</Button>
              <Button type="submit" variant="primary" loading={busy}>
                {t('unit.confirmSale')}
              </Button>
            </Modal.Footer>
          </form>
        </Modal>
      )}

      {showDelete && (
        <ConfirmDialog
          title={t('unit.deleteTitle')}
          message={t('unit.deleteBody')}
          confirmLabel={t('unit.deleteAction')}
          danger
          busy={busy}
          onCancel={() => setShowDelete(false)}
          onConfirm={handleDelete}
        />
      )}
    </div>
  );
}
