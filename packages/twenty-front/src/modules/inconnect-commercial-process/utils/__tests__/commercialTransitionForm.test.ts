import {
  currentCommercialDate,
  permittedCommercialPhases,
} from '@/inconnect-commercial-process/utils/commercialTransitionForm';
import { getTestEnrichedObjectMetadataItemsMock } from '~/testing/utils/getTestEnrichedObjectMetadataItemsMock';

it('uses the date in Mexico City on both sides of UTC midnight', () => {
  expect(currentCommercialDate(new Date('2026-12-04T00:30:00Z'))).toBe(
    '2026-12-03',
  );
  expect(currentCommercialDate(new Date('2026-12-04T06:30:00Z'))).toBe(
    '2026-12-04',
  );
});

it('filters the phases by stable option identity and does not use colors or labels', () => {
  const base = getTestEnrichedObjectMetadataItemsMock()[0].fields[0];
  const options = [
    {
      id: 'first',
      label: 'Same label',
      value: 'FIRST',
      color: 'red' as const,
      position: 0,
    },
    {
      id: 'second',
      label: 'Same label',
      value: 'SECOND',
      color: 'red' as const,
      position: 1,
    },
  ];
  const dependency = {
    controllerFieldId: 'stage',
    dependentFieldId: 'phase',
    pairs: [
      { controllerOptionKey: 'id:completed', dependentOptionKey: 'id:second' },
    ],
  };
  expect(
    permittedCommercialPhases(dependency, { ...base, options }, 'id:completed'),
  ).toEqual([options[1]]);
  expect(
    permittedCommercialPhases(dependency, { ...base, options }, 'id:unknown'),
  ).toEqual([]);
});
