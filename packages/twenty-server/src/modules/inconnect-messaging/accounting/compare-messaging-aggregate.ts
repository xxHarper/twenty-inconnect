import { z } from 'zod';

import { providerAggregateSchema } from 'src/modules/inconnect-messaging/accounting/messaging-accounting.contract';
import { subtractMonetaryDecimals } from 'src/modules/inconnect-messaging/accounting/messaging-money';

type Aggregate = z.infer<typeof providerAggregateSchema>;
type EstimatedPopulation = Pick<
  Aggregate,
  | 'component'
  | 'providerAccountId'
  | 'periodFrom'
  | 'periodUntil'
  | 'granularity'
  | 'currency'
  | 'dimensions'
  | 'amount'
  | 'volume'
> & {
  complete: boolean;
};

// An accredited population must already match the aggregate's billing scope.
export const compareMessagingAggregate = (
  estimate: EstimatedPopulation,
  observation: Aggregate,
) => {
  const matchingScope =
    estimate.component === observation.component &&
    estimate.providerAccountId === observation.providerAccountId &&
    estimate.granularity === observation.granularity &&
    estimate.periodFrom === observation.periodFrom &&
    estimate.periodUntil === observation.periodUntil &&
    estimate.currency === observation.currency &&
    Object.entries({ ...estimate.dimensions, ...observation.dimensions }).every(
      ([key]) => {
        const dimension = key as keyof Aggregate['dimensions'];

        return (
          estimate.dimensions[dimension] === observation.dimensions[dimension]
        );
      },
    );

  if (!matchingScope)
    return { state: 'SCOPE_CONFLICT', difference: null } as const;

  if (
    !estimate.complete ||
    estimate.volume === undefined ||
    observation.volume === undefined ||
    estimate.volume !== observation.volume
  ) {
    return { state: 'INCOMPLETE_POPULATION', difference: null } as const;
  }

  return {
    state: 'COMPARED',
    difference: subtractMonetaryDecimals(observation.amount, estimate.amount),
  } as const;
};
