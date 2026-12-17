import {
  type EstimableComponent,
  type MessagingTariff,
  type Qualification,
  type TariffScope,
} from 'src/modules/inconnect-messaging/accounting/messaging-accounting.contract';
import {
  type MetaWhatsappPricing,
  summarizeMetaWhatsappPricing,
} from 'src/modules/inconnect-messaging/providers/meta/meta-whatsapp-pricing';

type PricingStatus = ReturnType<typeof summarizeMetaWhatsappPricing>;
type ScopedTariff = Omit<MessagingTariff, 'source' | 'version'> & {
  id: string;
};
export type MetaPricingObservation = {
  receiptId: string;
  kind: string;
  occurredAt: string | null;
  pricing: MetaWhatsappPricing;
};

export type EstimationBasis = {
  component: EstimableComponent;
  classification: PricingStatus;
  category: string | null;
  scope: TariffScope | null;
  effectiveAt: string | null;
  basisConflict: boolean;
};

export const tariffScopeKey = (scope: TariffScope) =>
  JSON.stringify([
    scope.market,
    scope.category,
    scope.pricingModel,
    scope.pricingType,
    scope.volumeTier,
    scope.contract,
    scope.direction,
    scope.currency,
  ]);

export const resolveEstimationBasis = (
  component: EstimableComponent,
  direction: TariffScope['direction'],
  observations: MetaPricingObservation[],
  qualifications: Qualification[],
  inboundReceiptId: string | null = null,
): EstimationBasis => {
  if (
    component === 'META_DIRECT' &&
    direction === 'INBOUND' &&
    inboundReceiptId !== null
  ) {
    const contradictory = qualifications.some(
      ({ classification, scope }) =>
        classification === 'BILLABLE' || scope.direction !== 'INBOUND',
    );

    return {
      component,
      classification: contradictory ? 'CONTRADICTORY' : 'FREE',
      category: null,
      scope: null,
      effectiveAt: null,
      basisConflict: contradictory,
    };
  }

  const qualification = qualifications[0];
  const meta = component === 'META_DIRECT';
  const prices = observations.map(({ pricing }) => pricing);
  const category = [
    ...new Set(
      prices.flatMap(({ category }) => (category == null ? [] : [category])),
    ),
  ];
  const deliveryTimes = [
    ...new Set(
      observations.flatMap(({ kind, occurredAt }) =>
        kind === 'delivered' && occurredAt !== null ? [occurredAt] : [],
      ),
    ),
  ];
  const scope = qualification?.scope ?? null;
  const billabilityClaims = new Set(
    qualifications.flatMap((item) =>
      item.classification === null ? [] : [item.classification],
    ),
  );
  const classification = meta
    ? summarizeMetaWhatsappPricing(prices)
    : billabilityClaims.size > 1
      ? 'CONTRADICTORY'
      : ([...billabilityClaims][0] ??
        (qualification ? 'UNKNOWN' : 'NO_EVIDENCE'));
  const effectiveAt =
    qualification?.effectiveAt ??
    (meta && deliveryTimes.length === 1 ? deliveryTimes[0] : null);
  const basis = {
    component,
    classification,
    category: meta
      ? category.length === 1
        ? category[0]
        : null
      : (scope?.category ?? null),
    scope,
    effectiveAt,
    basisConflict: false,
  };

  const qualificationConflict = qualifications.some(
    (item) =>
      item.scope.direction !== direction ||
      item.effectiveAt !== qualification.effectiveAt ||
      tariffScopeKey(item.scope) !== tariffScopeKey(qualification.scope),
  );
  const metaConflict =
    meta &&
    scope !== null &&
    (prices.some(
      (price) =>
        (price.category != null && price.category !== scope.category) ||
        (price.pricing_model != null &&
          price.pricing_model !== scope.pricingModel) ||
        (price.type != null && price.type !== scope.pricingType),
    ) ||
      (billabilityClaims.size > 0 &&
        (classification === 'FREE' || classification === 'BILLABLE') &&
        (billabilityClaims.size !== 1 ||
          !billabilityClaims.has(classification))) ||
      (qualification?.effectiveAt != null &&
        deliveryTimes.some(
          (instant) => instant !== qualification.effectiveAt,
        )));

  if (
    qualificationConflict ||
    metaConflict ||
    (meta && deliveryTimes.length > 1)
  ) {
    return {
      ...basis,
      basisConflict: true,
      scope: null,
      effectiveAt: null,
      category: meta ? basis.category : null,
    };
  }

  return basis;
};

export type EstimatedCost = EstimationBasis & {
  status:
    | 'FREE'
    | 'BILLABLE_UNRATED'
    | 'ESTIMATED'
    | 'INSUFFICIENT'
    | 'CONTRADICTORY';
  currency: string | null;
  amount: string | null;
  tariffId: string | null;
};

export const estimateMessagingCost = (
  basis: EstimationBasis,
  rates: ScopedTariff[],
): EstimatedCost => {
  const { classification, scope, effectiveAt } = basis;
  const result = {
    ...basis,
    currency: scope?.currency ?? null,
    amount: null,
    tariffId: null,
  };

  if (basis.basisConflict || classification === 'CONTRADICTORY')
    return { ...result, status: 'CONTRADICTORY' };
  if (classification === 'FREE')
    return { ...result, status: 'FREE', amount: '0' };
  if (classification !== 'BILLABLE')
    return { ...result, status: 'INSUFFICIENT' };

  const applicable =
    effectiveAt === null || scope === null
      ? []
      : rates.filter(
          (rate) =>
            rate.component === basis.component &&
            tariffScopeKey(rate.scope) === tariffScopeKey(scope) &&
            rate.effectiveFrom <= effectiveAt &&
            (rate.effectiveUntil === null || effectiveAt < rate.effectiveUntil),
        );

  if (applicable.length > 1) return { ...result, status: 'CONTRADICTORY' };
  const rate = applicable[0];

  return rate
    ? { ...result, status: 'ESTIMATED', amount: rate.amount, tariffId: rate.id }
    : { ...result, status: 'BILLABLE_UNRATED' };
};
