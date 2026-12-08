import { createHash } from 'crypto';

import { UserInputError } from 'src/engine/core-modules/graphql/utils/graphql-errors.util';
import {
  isCommercialDate,
  isCommercialUuid,
} from 'src/engine/core-modules/inconnect-commercial-process/commercial-process-definition';

export const invalidTransition = () =>
  new UserInputError(
    'Complete the stage, phase and required commercial fields.',
  );

export const parseCommercialTransition = (raw: unknown) => {
  if (typeof raw !== 'object' || !raw || Array.isArray(raw))
    throw invalidTransition();
  const input = raw as Record<string, unknown>;
  const {
    attemptId,
    version,
    processRevision,
    rulesRevision,
    dependenciesRevision,
    stageKey,
    phaseKey,
    extras,
    folio,
  } = input;
  if (
    !isCommercialUuid(attemptId) ||
    typeof version !== 'string' ||
    !/^[0-9a-f]{32}$/.test(version) ||
    typeof processRevision !== 'string' ||
    !/^\d{1,19}$/.test(processRevision) ||
    typeof rulesRevision !== 'string' ||
    !/^\d{1,19}$/.test(rulesRevision) ||
    typeof dependenciesRevision !== 'string' ||
    !/^\d{1,19}$/.test(dependenciesRevision) ||
    typeof stageKey !== 'string' ||
    stageKey.length > 303 ||
    typeof phaseKey !== 'string' ||
    phaseKey.length > 303 ||
    typeof extras !== 'object' ||
    !extras ||
    Array.isArray(extras)
  )
    throw invalidTransition();

  const fields = Object.entries(extras).sort(([a], [b]) => a.localeCompare(b));
  if (
    fields.length > 100 ||
    fields.some(
      ([id, value]) =>
        !isCommercialUuid(id) ||
        typeof value !== 'string' ||
        value.length > 20_000,
    )
  )
    throw invalidTransition();

  if (
    folio !== null &&
    (typeof folio !== 'object' || !folio || Array.isArray(folio))
  ) {
    throw invalidTransition();
  }
  let newFolio: { number: string; date: string } | null = null;
  if (folio) {
    const { number, date } = folio as Record<string, unknown>;
    if (
      typeof number !== 'string' ||
      !number.trim() ||
      number.length > 300 ||
      !isCommercialDate(date)
    ) {
      throw invalidTransition();
    }
    newFolio = { number, date };
  }

  return {
    attemptId: attemptId.toLowerCase(),
    version,
    processRevision,
    rulesRevision,
    dependenciesRevision,
    stageKey,
    phaseKey,
    extras: Object.fromEntries(fields) as Record<string, string>,
    folio: newFolio,
  };
};

export type CommercialTransitionInput = ReturnType<
  typeof parseCommercialTransition
>;

export const commercialRequestHash = (
  recordId: string,
  input: CommercialTransitionInput,
) =>
  createHash('sha256')
    .update(JSON.stringify({ recordId, input }))
    .digest('hex');
