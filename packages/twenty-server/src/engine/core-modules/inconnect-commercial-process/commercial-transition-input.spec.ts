import { GUARDS_METADATA } from '@nestjs/common/constants';
import {
  GraphQLSchemaBuilderModule,
  GraphQLSchemaFactory,
} from '@nestjs/graphql';
import { Test } from '@nestjs/testing';

import { CommercialProcessResolver } from 'src/engine/core-modules/inconnect-commercial-process/commercial-process.resolver';
import {
  commercialRequestHash,
  parseCommercialTransition,
} from 'src/engine/core-modules/inconnect-commercial-process/commercial-transition-input';
import { WorkspaceAuthGuard } from 'src/engine/guards/workspace-auth.guard';

const attempt = {
  attemptId: '00000000-0000-0000-0000-000000000001',
  version: 'b3c390b1227532fb9fe577ef21426cc9',
  processRevision: '1',
  dependenciesRevision: '2',
  rulesRevision: '3',
  stageKey: 'id:finished',
  phaseKey: 'id:registered',
  extras: {},
  folio: { number: 'ISO-000001', date: '2028-02-29' },
};

describe('commercial transition input', () => {
  it('preserves date-only values and defers the folio number format to CP-01', () => {
    expect(
      parseCommercialTransition({
        ...attempt,
        folio: { ...attempt.folio, number: 'invalid for CP-01' },
      }).folio,
    ).toEqual({ number: 'invalid for CP-01', date: '2028-02-29' });
    expect(() =>
      parseCommercialTransition({
        ...attempt,
        folio: { ...attempt.folio, date: '2026-02-29' },
      }),
    ).toThrow();
    expect(() =>
      parseCommercialTransition({
        ...attempt,
        folio: { ...attempt.folio, date: '2028-02-29T23:00:00Z' },
      }),
    ).toThrow();
  });

  it('canonicalizes a replay and changes the fingerprint if its target or submitted date changes', () => {
    const first = '00000000-0000-0000-0000-000000000002';
    const second = '00000000-0000-0000-0000-000000000003';
    const a = parseCommercialTransition({
      ...attempt,
      extras: { [first]: 'a', [second]: 'b' },
    });
    const b = parseCommercialTransition({
      ...attempt,
      extras: { [second]: 'b', [first]: 'a' },
    });
    expect(commercialRequestHash(first, a)).toBe(
      commercialRequestHash(first, b),
    );
    expect(commercialRequestHash(second, a)).not.toBe(
      commercialRequestHash(first, a),
    );
    expect(
      commercialRequestHash(first, {
        ...a,
        folio: { ...attempt.folio, date: '2028-03-01' },
      }),
    ).not.toBe(commercialRequestHash(first, a));
  });

  it('registers isolated state, history and transition endpoints and protects publication', async () => {
    const module = await Test.createTestingModule({
      imports: [GraphQLSchemaBuilderModule],
    }).compile();
    await module.init();
    try {
      const schema = await module
        .get(GraphQLSchemaFactory)
        .create([CommercialProcessResolver]);
      expect(Object.keys(schema.getQueryType()?.getFields() ?? {})).toEqual([
        'inconnectCommercialProcess',
        'inconnectCommercialRecordState',
        'inconnectCommercialTransitionHistory',
      ]);
      expect(
        schema
          .getMutationType()
          ?.getFields()
          .executeInconnectCommercialTransition.args.map(({ name }) => name),
      ).toEqual(['objectId', 'recordId', 'input']);
      expect(
        Reflect.getMetadata(GUARDS_METADATA, CommercialProcessResolver),
      ).toContain(WorkspaceAuthGuard);
      expect(
        Reflect.getMetadata(
          GUARDS_METADATA,
          CommercialProcessResolver.prototype.publishInconnectCommercialProcess,
        ),
      ).toHaveLength(1);
    } finally {
      await module.close();
    }
  });
});
