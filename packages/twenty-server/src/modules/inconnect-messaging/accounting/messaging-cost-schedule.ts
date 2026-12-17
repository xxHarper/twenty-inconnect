import { z } from 'zod';

export const MESSAGING_PERIODIC_COST_JOB = 'MessagingPeriodicCostJob';

const positiveInteger = (max: number, fallback: string) =>
  z
    .string()
    .regex(/^[1-9]\d*$/)
    .default(fallback)
    .transform(Number)
    .pipe(z.number().int().max(max));

export const readMessagingCostSchedule = () => {
  const hours = z
    .enum(['1', '2', '3', '4', '6', '8', '12', '24'])
    .default('1')
    .parse(process.env.INCONNECT_MESSAGING_COST_PERIOD_HOURS);

  return {
    pattern: hours === '24' ? '0 0 * * *' : `0 */${hours} * * *`,
    batchSize: positiveInteger(25, '10').parse(
      process.env.INCONNECT_MESSAGING_COST_BATCH_SIZE,
    ),
    maxIntents: positiveInteger(500, '100').parse(
      process.env.INCONNECT_MESSAGING_COST_MAX_INTENTS,
    ),
    budgetSeconds: positiveInteger(40, '20').parse(
      process.env.INCONNECT_MESSAGING_COST_BUDGET_SECONDS,
    ),
  };
};
