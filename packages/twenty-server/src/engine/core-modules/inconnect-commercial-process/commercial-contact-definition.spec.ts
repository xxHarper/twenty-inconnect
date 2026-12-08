import { FieldMetadataType } from 'twenty-shared/types';

import {
  parseCommercialContactRequirements,
  resolveCommercialContactRequirements,
} from 'src/engine/core-modules/inconnect-commercial-process/commercial-contact-definition';
import { type FieldMetadataEntity } from 'src/engine/metadata-modules/field-metadata/field-metadata.entity';

const sourceId = '00000000-0000-4000-8000-000000000001';
const phoneId = '00000000-0000-4000-8000-000000000002';
const settings = {
  enabled: true,
  originStageOptionKey: 'id:open',
  sourceFieldId: sourceId,
  exemptSourceOptionKeys: ['id:a', 'id:b', 'id:c', 'id:d'],
  phoneFieldId: phoneId,
  longCallSeconds: 10,
  minimumLongCalls: 1,
  minimumShortCalls: 2,
  exemptExistingFolio: true,
  exemptShortMexicanPhone: true,
};

const field = (
  id: string,
  type: FieldMetadataType,
  options: { id?: string; value: string }[] = [],
) =>
  ({
    id,
    type,
    options,
    objectMetadataId: 'lead',
    isActive: true,
    isSystem: false,
  }) as FieldMetadataEntity;

const stage = field('stage', FieldMetadataType.SELECT, [
  { id: 'open', value: 'OPEN' },
]);
const phase = field('phase', FieldMetadataType.SELECT);
const source = field(sourceId, FieldMetadataType.SELECT, [
  { id: 'a', value: 'REFERRAL' },
  { id: 'b', value: 'WHATSAPP' },
  { id: 'c', value: 'EXTERNAL' },
  { id: 'd', value: 'PARTNER' },
]);
const phone = field(phoneId, FieldMetadataType.PHONES);

it('resolves all four source identities to their current values', () => {
  const contact = resolveCommercialContactRequirements(
    parseCommercialContactRequirements(settings),
    stage,
    phase,
    [source, phone],
  );
  expect(contact.originStage).toBe('OPEN');
  expect([...contact.exemptSources]).toEqual([
    'REFERRAL',
    'WHATSAPP',
    'EXTERNAL',
    'PARTNER',
  ]);
});

it.each([
  { minimumLongCalls: 0 },
  { minimumShortCalls: 1.5 },
  { longCallSeconds: -10 },
  { originStageOptionKey: 'value:OPEN' },
  { exemptSourceOptionKeys: ['value:REFERRAL'] },
  { enabled: 'true' },
  { unsupportedExpression: 'OR' },
])('rejects invalid scope or thresholds: %o', (patch) => {
  expect(() =>
    parseCommercialContactRequirements({ ...settings, ...patch }),
  ).toThrow();
});

it.each([
  [
    'exempt source removed',
    { ...settings, exemptSourceOptionKeys: ['id:removed'] },
    [source, phone],
  ],
  [
    'duplicate source key',
    { ...settings, exemptSourceOptionKeys: ['id:a', 'id:a'] },
    [source, phone],
  ],
  ['phone removed', settings, [source]],
  [
    'phone on a different object',
    settings,
    [source, { ...phone, objectMetadataId: 'other' }],
  ],
  ['source inactive', settings, [{ ...source, isActive: false }, phone]],
])('rejects invalid live metadata (%s)', (_label, contact, fields) => {
  expect(() =>
    resolveCommercialContactRequirements(contact, stage, phase, fields),
  ).toThrow();
});
