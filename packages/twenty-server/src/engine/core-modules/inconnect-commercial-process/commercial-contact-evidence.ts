import { phonesCompositeType } from 'twenty-shared/types';
import { TEXT_FIELD_VALIDATION_VALUE_MAX_LENGTH } from 'twenty-shared/utils';

import {
  commercialContactOptionValue,
  type CommercialContactRequirements,
  parseCommercialContactRequirements,
  resolveCommercialContactRequirements,
} from 'src/engine/core-modules/inconnect-commercial-process/commercial-contact-definition';
import {
  type CommercialProcessConfiguration,
  type resolveCommercialProcess,
} from 'src/engine/core-modules/inconnect-commercial-process/commercial-process-definition';
import {
  commercialTable,
  quoteCommercialIdentifier,
} from 'src/engine/core-modules/inconnect-commercial-process/commercial-process-settings.service';
import { isShortMexicanCommercialPhone } from 'src/engine/core-modules/inconnect-commercial-process/is-short-mexican-commercial-phone';
import { type FieldMetadataEntity } from 'src/engine/metadata-modules/field-metadata/field-metadata.entity';
import { computeCompositeColumnName } from 'src/engine/metadata-modules/field-metadata/utils/compute-column-name.util';
import { computeMorphOrRelationFieldJoinColumnName } from 'src/engine/metadata-modules/field-metadata/utils/compute-morph-or-relation-field-join-column-name.util';
import { compileTextFieldValidationSettings } from 'src/engine/metadata-modules/flat-field-metadata/utils/compile-text-field-validation-settings.util';
import { type WorkspaceQueryRunner } from 'src/engine/twenty-orm/query-runner/workspace-query-runner';
import { readCommercialVoiceEvidence } from 'src/modules/inconnect-voice/inconnect-voice-commercial-activity';

type ContactProcess = ReturnType<typeof resolveCommercialProcess> & {
  configuration: CommercialProcessConfiguration;
  fields: FieldMetadataEntity[];
};

type CallThresholds = Pick<
  CommercialContactRequirements,
  'longCallSeconds' | 'minimumLongCalls' | 'minimumShortCalls'
>;

export type CommercialContactStatus =
  | { state: 'not-applicable' | 'satisfied' | 'unavailable' }
  | { state: 'required'; thresholds: CallThresholds };

const existingFolio = async (
  runner: WorkspaceQueryRunner,
  process: ContactProcess,
  workspaceId: string,
  recordId: string,
  lock: boolean,
) => {
  const settings = process.number.settings;
  const validation = compileTextFieldValidationSettings(
    settings && 'textValidation' in settings ? settings.textValidation : null,
  );

  if (!validation) throw new Error('Invalid Folio field validation');

  const number = quoteCommercialIdentifier(process.number.name);
  const relation = quoteCommercialIdentifier(
    computeMorphOrRelationFieldJoinColumnName(process.relation),
  );
  // This internal existence test never returns Folio identity or content.
  const rows: { number: string }[] = await runner.query(
    `SELECT ${number} AS number FROM ${commercialTable(workspaceId, process.folio)}
     WHERE ${relation} = $1 AND "deletedAt" IS NULL AND ${number} <> ''
       AND length(${number}) <= $2
     ${lock ? 'FOR SHARE' : ''}`,
    [recordId, TEXT_FIELD_VALIDATION_VALUE_MAX_LENGTH],
  );

  return rows.some(
    ({ number }) => number.trim() && validation.regex.test(number),
  );
};

export const checkCommercialContact = async ({
  runner,
  process,
  workspaceId,
  recordId,
  currentStage,
  lock,
}: {
  runner: WorkspaceQueryRunner;
  process: ContactProcess;
  workspaceId: string;
  recordId: string;
  currentStage: string | null;
  lock: boolean;
}): Promise<CommercialContactStatus> => {
  const published = process.configuration.definition?.contactRequirements;

  if (published === undefined || published.enabled === false) {
    return { state: 'not-applicable' };
  }
  if (
    commercialContactOptionValue(
      process.stage,
      published.originStageOptionKey,
    ) !== currentStage
  ) {
    return { state: 'not-applicable' };
  }

  const contact = parseCommercialContactRequirements(published);
  const { source, phone, exemptSources } = resolveCommercialContactRequirements(
    contact,
    process.stage,
    process.phase,
    process.fields,
  );
  const phoneColumns = phonesCompositeType.properties
    .filter(({ name }) => name !== 'additionalPhones')
    .map(
      (property) =>
        `${quoteCommercialIdentifier(computeCompositeColumnName(phone, property))} AS ${quoteCommercialIdentifier(property.name)}`,
    );

  // The caller has already authorized this exact Lead and locked its row.
  // The persisted old values stay internal, including any unreadable fields.
  const [lead]: ({
    source: string | null;
  } & Parameters<typeof isShortMexicanCommercialPhone>[0])[] =
    await runner.query(
      `SELECT ${quoteCommercialIdentifier(source.name)} AS source, ${phoneColumns.join(', ')}
     FROM ${commercialTable(workspaceId, process.lead)} WHERE id = $1 AND "deletedAt" IS NULL`,
      [recordId],
    );
  if (!lead) throw new Error('Missing commercial record evidence');

  if (
    (lead.source !== null && exemptSources.has(lead.source)) ||
    (contact.exemptShortMexicanPhone && isShortMexicanCommercialPhone(lead)) ||
    (contact.exemptExistingFolio &&
      (await existingFolio(runner, process, workspaceId, recordId, lock)))
  ) {
    return { state: 'satisfied' };
  }

  const thresholds = {
    longCallSeconds: contact.longCallSeconds,
    minimumLongCalls: contact.minimumLongCalls,
    minimumShortCalls: contact.minimumShortCalls,
  };
  const satisfied = await readCommercialVoiceEvidence(
    runner,
    { workspaceId, objectId: process.lead.id, recordId, ...thresholds },
    lock,
  );

  return satisfied ? { state: 'satisfied' } : { state: 'required', thresholds };
};
