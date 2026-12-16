import {
  metaWhatsappPricingSchema,
  summarizeMetaWhatsappPricing,
} from 'src/modules/inconnect-messaging/providers/meta/meta-whatsapp-pricing';

export const classifyAccountingMetaObservations = (observations: unknown[]) =>
  summarizeMetaWhatsappPricing(
    observations.map((observation) => {
      const parsed = metaWhatsappPricingSchema.safeParse(observation);

      return parsed.success ? parsed.data : { malformed: true };
    }),
  );

type PricingCohort = { day: string; observations: unknown[]; messages: string };
type PricingCounts = {
  freeMessageCount: string;
  billableMessageCount: string;
};
export type AccountingPricingProjection = PricingCounts & {
  pricingCohorts: PricingCohort[];
  pricingEvidenceMessageCount: string;
  metaBillableMessageCount: string;
  contradictoryMessageCount: string;
  periods: (PricingCounts & { day: string })[];
};

export const completeAccountingPricingCounts = <T>(
  projection: T & AccountingPricingProjection,
) => {
  const { pricingCohorts, ...report } = projection;
  const unavailable = pricingCohorts.length > 1000;
  const zero = BigInt(0);
  const counts = { FREE: zero, BILLABLE: zero, CONTRADICTORY: zero };
  const daily = new Map<string, { FREE: bigint; BILLABLE: bigint }>();

  if (!unavailable) {
    for (const { day, observations, messages } of pricingCohorts) {
      const classification = classifyAccountingMetaObservations(observations);

      if (classification === 'NO_EVIDENCE' || classification === 'UNKNOWN')
        continue;

      const count = BigInt(messages);

      counts[classification] += count;
      if (classification !== 'CONTRADICTORY') {
        const bucket = daily.get(day) ?? { FREE: zero, BILLABLE: zero };

        bucket[classification] += count;
        daily.set(day, bucket);
      }
    }
  }

  const free = BigInt(report.freeMessageCount) + counts.FREE;
  const billable = BigInt(report.billableMessageCount) + counts.BILLABLE;
  const contradictory =
    BigInt(report.contradictoryMessageCount) + counts.CONTRADICTORY;

  return {
    ...report,
    pricingClassificationAvailable: !unavailable,
    freeMessageCount: unavailable ? null : free.toString(),
    billableMessageCount: unavailable ? null : billable.toString(),
    metaBillableMessageCount: unavailable
      ? null
      : (BigInt(report.metaBillableMessageCount) + counts.BILLABLE).toString(),
    contradictoryMessageCount: unavailable ? null : contradictory.toString(),
    unclassifiedPricingMessageCount: unavailable
      ? null
      : (
          BigInt(report.pricingEvidenceMessageCount) -
          free -
          billable -
          contradictory
        ).toString(),
    periods: report.periods.map((period) => ({
      ...period,
      freeMessageCount: unavailable
        ? null
        : (
            BigInt(period.freeMessageCount) +
            (daily.get(period.day)?.FREE ?? zero)
          ).toString(),
      billableMessageCount: unavailable
        ? null
        : (
            BigInt(period.billableMessageCount) +
            (daily.get(period.day)?.BILLABLE ?? zero)
          ).toString(),
    })),
  };
};
