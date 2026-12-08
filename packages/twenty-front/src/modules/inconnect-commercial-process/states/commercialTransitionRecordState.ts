import { createAtomState } from '@/ui/utilities/state/jotai/utils/createAtomState';

export const commercialTransitionRecordState = createAtomState<string | null>({
  key: 'commercialTransitionRecordState',
  defaultValue: null,
});

export const commercialModalId = (recordId: string) =>
  `commercial-transition-${recordId}`;
