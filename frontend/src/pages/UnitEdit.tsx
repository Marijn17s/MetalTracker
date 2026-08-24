import {FormEvent, useEffect, useMemo, useState} from 'react';
import {GetUnit, UpdateHoldingUnit} from '../../wailsjs/go/main/App';
import {Button} from '../components/Button';
import {ConfirmDialog} from '../components/ConfirmDialog';
import {DateInput} from '../components/DateInput';
import {useLocale} from '../i18n/LocaleContext';
import {Form, MetalSymbol, UnitStatus, UnitValuation, WeightUnit} from '../types';
import {formatAppError} from '../utils/errors';
import {
  conditionChoices,
  formLabel,
  isUnusualPurityPercent,
  isValidPurityPercent,
  metalLabel,
  NumericInputValue,
  numericInputValue,
  percentToPartsPerThousand,
  storedPurityToPercent,
  todayISO,
} from '../utils/format';

interface UnitEditProps {
  unitId: string;
  onBack: () => void;
  onSaved: () => void;
}

interface EditFormState {
  metal: MetalSymbol;
  form: Form;
  weight: NumericInputValue;
  weightUnit: WeightUnit;
  purity: NumericInputValue;
  brand: string;
  productName: string;
  purchasePrice: NumericInputValue;
  spotWorthAtPurchase: NumericInputValue;
  isGift: boolean;
  purchasedAt: string;
  notes: string;
  dealer: string;
  status: UnitStatus;
  soldAt: string;
  salePrice: NumericInputValue;
  storageLocation: string;
  condition: string;
  mintageYear: NumericInputValue;
}

type TouchedField = 'weight' | 'purity' | 'purchasePrice' | 'spotWorthAtPurchase' | 'salePrice';

function toDateInput(value?: string): string {
  if (!value) return todayISO();
  return value.slice(0, 10);
}

function toEditForm(unit: UnitValuation): EditFormState {
  return {
    metal: unit.metal,
    form: unit.form,
    weight: unit.weightGrams,
    weightUnit: 'g',
    purity: storedPurityToPercent(unit.purity),
    brand: unit.brand,
    productName: unit.productName,
    purchasePrice: unit.purchasePrice,
    spotWorthAtPurchase: unit.spotWorthAtPurchase,
    isGift: Boolean(unit.isGift),
    purchasedAt: toDateInput(unit.purchasedAt),
    notes: unit.notes,
    dealer: unit.dealer,
    status: unit.status,
    soldAt: toDateInput(unit.soldAt) || todayISO(),
    salePrice: unit.salePrice ?? unit.purchasePrice,
    storageLocation: unit.storageLocation || '',
    condition: unit.condition || '',
    mintageYear: unit.mintageYear || '',
  };
}

export function UnitEdit({unitId, onBack, onSaved}: UnitEditProps) {
  const {t} = useLocale();
  const [unit, setUnit] = useState<UnitValuation | null>(null);
  const [editForm, setEditForm] = useState<EditFormState | null>(null);
  const [initialForm, setInitialForm] = useState<EditFormState | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [showDiscard, setShowDiscard] = useState(false);
  const [touched, setTouched] = useState<Partial<Record<TouchedField, boolean>>>({});

  useEffect(() => {
    GetUnit(unitId)
      .then((result) => {
        const valuation = result as UnitValuation;
        const nextForm = toEditForm(valuation);
        setUnit(valuation);
        setEditForm(nextForm);
        setInitialForm(nextForm);
      })
      .catch((err) => setError(formatAppError(err)));
  }, [unitId]);

  const dirty = useMemo(() => {
    if (!editForm || !initialForm) return false;
    return JSON.stringify(editForm) !== JSON.stringify(initialForm);
  }, [editForm, initialForm]);

  function requestBack() {
    if (dirty) {
      setShowDiscard(true);
      return;
    }
    onBack();
  }

  async function handleEdit(event: FormEvent) {
    event.preventDefault();
    if (!editForm) return;
    setError('');
    if (editForm.purity === '' || !isValidPurityPercent(Number(editForm.purity))) {
      setTouched((current) => ({...current, purity: true}));
      setError(t('add.invalidPurity'));
      return;
    }
    if (editForm.weight === '' || Number(editForm.weight) <= 0) {
      setTouched((current) => ({...current, weight: true}));
      setError(t('add.invalidWeight'));
      return;
    }
    setBusy(true);
    try {
      await UpdateHoldingUnit({
        unitId,
        metal: editForm.metal,
        form: editForm.form,
        weight: Number(editForm.weight),
        weightUnit: editForm.weightUnit,
        purity: percentToPartsPerThousand(Number(editForm.purity)),
        brand: editForm.brand,
        productName: editForm.productName,
        purchasePrice: editForm.isGift ? 0 : Number(editForm.purchasePrice),
        spotWorthAtPurchase: Number(editForm.spotWorthAtPurchase),
        isGift: editForm.isGift,
        purchasedAt: editForm.purchasedAt,
        notes: editForm.notes,
        dealer: editForm.dealer,
        status: editForm.status,
        soldAt: editForm.status === 'sold' ? editForm.soldAt : '',
        salePrice: editForm.status === 'sold' ? Number(editForm.salePrice) : undefined,
        storageLocation: editForm.storageLocation,
        condition: editForm.condition,
        mintageYear: editForm.mintageYear === '' ? 0 : Number(editForm.mintageYear),
      } as never);
      onSaved();
    } catch (err) {
      setError(formatAppError(err));
    } finally {
      setBusy(false);
    }
  }

  if (!unit || !editForm) {
    return <div className="glass panel"><div className="skeleton skeleton-chart" /></div>;
  }

  const weightInvalid = touched.weight && (editForm.weight === '' || Number(editForm.weight) <= 0);
  const purityInvalid = touched.purity && (editForm.purity === '' || !isValidPurityPercent(Number(editForm.purity)));
  const purchaseInvalid = touched.purchasePrice && !editForm.isGift && (editForm.purchasePrice === '' || Number(editForm.purchasePrice) < 0);
  const spotInvalid = touched.spotWorthAtPurchase && (editForm.spotWorthAtPurchase === '' || Number(editForm.spotWorthAtPurchase) < 0);
  const saleInvalid = touched.salePrice && editForm.status === 'sold' && (editForm.salePrice === '' || Number(editForm.salePrice) < 0);

  return (
    <div className="page-stack">
      <header className="page-header detail-header">
        <div>
          <Button variant="ghost" className="back-btn" onClick={requestBack}>{t('unit.back')}</Button>
          <p className="eyebrow">{t('unit.edit')}</p>
          <h1>{t('unit.editTitle')}</h1>
          <p className="muted">
            {unit.productName || `${metalLabel(unit.metal)} ${formLabel(unit.form)}`}
          </p>
        </div>
      </header>

      <form className="glass panel form-panel" onSubmit={handleEdit}>
        <div className="form-grid form-grid-3">
          <label>
            {t('add.metal')}
            <select
              value={editForm.metal}
              onChange={(event) => setEditForm({...editForm, metal: event.target.value as MetalSymbol})}
            >
              <option value="XAU">{t('common.gold')}</option>
              <option value="XAG">{t('common.silver')}</option>
            </select>
          </label>
          <label>
            {t('add.form')}
            <select
              value={editForm.form}
              onChange={(event) => setEditForm({...editForm, form: event.target.value as Form})}
            >
              <option value="bar">{t('common.bar')}</option>
              <option value="coin">{t('common.coin')}</option>
              <option value="other">{t('common.other')}</option>
            </select>
          </label>
          <label>
            {t('add.weight')}
            <input
              type="number"
              min="0"
              step="any"
              value={editForm.weight}
              onChange={(event) => setEditForm({...editForm, weight: numericInputValue(event.target.value)})}
              onBlur={() => setTouched((current) => ({...current, weight: true}))}
              required
              aria-invalid={weightInvalid}
            />
            {weightInvalid && <span className="field-warning">{t('add.invalidWeight')}</span>}
          </label>
          <label>
            {t('add.unit')}
            <select
              value={editForm.weightUnit}
              onChange={(event) => setEditForm({...editForm, weightUnit: event.target.value as WeightUnit})}
            >
              <option value="g">{t('common.grams')}</option>
              <option value="troy_oz">{t('common.troyOz')}</option>
              <option value="kg">{t('common.kilograms')}</option>
            </select>
          </label>
          <label>
            {t('add.purity')}
            <div className="input-with-suffix">
              <input
                type="number"
                min="0"
                max="100"
                step="any"
                value={editForm.purity}
                onChange={(event) => setEditForm({...editForm, purity: numericInputValue(event.target.value)})}
                onBlur={() => setTouched((current) => ({...current, purity: true}))}
                required
                aria-invalid={purityInvalid}
              />
              <span className="input-suffix" aria-hidden="true">%</span>
            </div>
            {purityInvalid && <span className="field-warning">{t('add.invalidPurity')}</span>}
            {editForm.purity !== '' && isUnusualPurityPercent(Number(editForm.purity)) && (
              <span className="field-warning">{t('add.unusualPurity')}</span>
            )}
          </label>
          <label>
            {t('add.purchaseDate')}
            <DateInput
              value={editForm.purchasedAt}
              onChange={(next) => setEditForm({...editForm, purchasedAt: next})}
              required
            />
          </label>
          <label>
            {t('add.brand')}
            <input
              value={editForm.brand}
              onChange={(event) => setEditForm({...editForm, brand: event.target.value})}
            />
          </label>
          <label>
            {t('add.productName')}
            <input
              value={editForm.productName}
              onChange={(event) => setEditForm({...editForm, productName: event.target.value})}
            />
          </label>
          <label className={`gift-toggle span-3${editForm.isGift ? ' is-active' : ''}`}>
            <input
              type="checkbox"
              checked={editForm.isGift}
              onChange={(event) => setEditForm({
                ...editForm,
                isGift: event.target.checked,
                purchasePrice: event.target.checked ? 0 : editForm.purchasePrice,
              })}
            />
            <span className="gift-toggle-copy">
              <strong>{t('unit.isGift')}</strong>
              <span>{t('unit.giftHelp')}</span>
            </span>
          </label>
          <label>
            {t('unit.purchasePrice')}
            <input
              type="number"
              min="0"
              step="any"
              value={editForm.isGift ? 0 : editForm.purchasePrice}
              onChange={(event) => setEditForm({...editForm, purchasePrice: numericInputValue(event.target.value)})}
              onBlur={() => setTouched((current) => ({...current, purchasePrice: true}))}
              required={!editForm.isGift}
              disabled={editForm.isGift}
              aria-invalid={purchaseInvalid}
            />
            {purchaseInvalid && <span className="field-warning">{t('add.invalidAmount')}</span>}
          </label>
          <label>
            {t('unit.spotAtPurchase')}
            <input
              type="number"
              min="0"
              step="any"
              value={editForm.spotWorthAtPurchase}
              onChange={(event) => setEditForm({...editForm, spotWorthAtPurchase: numericInputValue(event.target.value)})}
              onBlur={() => setTouched((current) => ({...current, spotWorthAtPurchase: true}))}
              required
              aria-invalid={spotInvalid}
            />
            {spotInvalid && <span className="field-warning">{t('add.invalidAmount')}</span>}
          </label>
          <label>
            {t('unit.status')}
            <select
              value={editForm.status}
              onChange={(event) => setEditForm({...editForm, status: event.target.value as UnitStatus})}
            >
              <option value="held">{t('unit.statusHeld')}</option>
              <option value="sold">{t('unit.statusSold')}</option>
            </select>
          </label>
          <label>
            {t('unit.dealer')}
            <input
              value={editForm.dealer}
              onChange={(event) => setEditForm({...editForm, dealer: event.target.value})}
            />
          </label>
          <label>
            {t('unit.storage')}
            <input
              value={editForm.storageLocation}
              onChange={(event) => setEditForm({...editForm, storageLocation: event.target.value})}
            />
          </label>
          <label>
            {t('unit.condition')}
            <select
              value={editForm.condition}
              onChange={(event) => setEditForm({...editForm, condition: event.target.value})}
            >
              <option value="">{t('add.optional')}</option>
              {conditionChoices(editForm.condition).map((condition) => (
                <option key={condition} value={condition}>{condition}</option>
              ))}
            </select>
          </label>
          <label>
            {t('unit.mintageYear')}
            <input
              type="number"
              min="0"
              step="1"
              value={editForm.mintageYear}
              onChange={(event) => setEditForm({
                ...editForm,
                mintageYear: numericInputValue(event.target.value),
              })}
              placeholder={t('add.optional')}
            />
          </label>
          {editForm.status === 'sold' && (
            <>
              <label>
                {t('unit.saleDate')}
                <DateInput
                  value={editForm.soldAt}
                  onChange={(next) => setEditForm({...editForm, soldAt: next})}
                  required
                />
              </label>
              <label>
                {t('unit.salePrice')}
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={editForm.salePrice}
                  onChange={(event) => setEditForm({...editForm, salePrice: numericInputValue(event.target.value)})}
                  onBlur={() => setTouched((current) => ({...current, salePrice: true}))}
                  required
                  aria-invalid={saleInvalid}
                />
                {saleInvalid && <span className="field-warning">{t('add.invalidAmount')}</span>}
              </label>
            </>
          )}
          <label className="span-3">
            {t('unit.notes')}
            <input
              value={editForm.notes}
              onChange={(event) => setEditForm({...editForm, notes: event.target.value})}
            />
          </label>
        </div>
        {error && <p className="error-text">{error}</p>}
        <div className="sticky-form-actions">
          <Button variant="ghost" onClick={requestBack}>{t('common.cancel')}</Button>
          <Button type="submit" variant="primary" loading={busy}>
            {t('unit.saveChanges')}
          </Button>
        </div>
      </form>

      {showDiscard && (
        <ConfirmDialog
          title={t('modal.discardTitle')}
          message={t('modal.discardBody')}
          confirmLabel={t('modal.discard')}
          danger
          onCancel={() => setShowDiscard(false)}
          onConfirm={onBack}
        />
      )}
    </div>
  );
}