import { BadRequestException } from '@nestjs/common';

import {
  compareCommercialActivity,
  decodeCommercialActivityCursor,
  encodeCommercialActivityCursor,
  type CommercialActivityCursor,
} from 'src/modules/inconnect-commercial-activity/commercial-activity-cursor';

const first: CommercialActivityCursor = {
  occurredAt: '2026-12-04T18:02:00.002001Z',
  channel: 'voice',
  id: '00000000-0000-4000-8000-000000000001',
};

describe('Commercial Activity cursor', () => {
  it('round-trips PostgreSQL timestamp precision', () => {
    expect(
      decodeCommercialActivityCursor(encodeCommercialActivityCursor(first)),
    ).toEqual(first);
  });

  it('sorts by timestamp, channel and record identity in descending order', () => {
    const alternateChannel = { ...first, channel: 'whatsapp' } as const;
    const older = {
      ...alternateChannel,
      occurredAt: '2026-12-04T18:02:00.002000Z',
    };
    const alternateId = {
      ...first,
      id: '00000000-0000-4000-8000-000000000002',
    };

    expect(
      [first, older, alternateChannel, alternateId].sort(
        compareCommercialActivity,
      ),
    ).toEqual([alternateChannel, alternateId, first, older]);
  });

  it.each(['!', 'a'.repeat(241), ['repeated']])(
    'rejects an invalid cursor',
    (value) => {
      expect(() => decodeCommercialActivityCursor(value)).toThrow(
        BadRequestException,
      );
    },
  );

  it('rejects a cursor that has lost timestamp precision', () => {
    const encoded = encodeCommercialActivityCursor({
      ...first,
      occurredAt: '2026-12-04T18:02:00.002Z',
    });

    expect(() => decodeCommercialActivityCursor(encoded)).toThrow(
      BadRequestException,
    );
  });
});
