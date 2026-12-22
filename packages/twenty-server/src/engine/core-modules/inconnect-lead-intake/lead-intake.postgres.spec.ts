import { DataSource, type QueryRunner } from 'typeorm';

import { CreateInconnectLeadIntakeFastInstanceCommand } from 'src/database/commands/upgrade-version-command/2-32/2-32-instance-command-fast-1797958800000-create-inconnect-lead-intake';
import { publishFolioAttribution } from './folio-attribution-store';
import {
  lockLeadIdentityTable,
  publishLeadIdentity,
  resolveLeadIdentity,
  type LeadIdentityConfiguration,
} from './lead-identity-store';
import {
  lockInconnectPhoneIdentity,
  parseInconnectPhoneIdentity,
} from 'src/engine/utils/inconnect-phone-identity.util';
import {
  appendLeadIntakeEvent,
  nextLeadReentryCount,
} from './lead-intake-event';
import {
  linkedIntakeIdentityGuardSql,
  recordWhatsAppIntakeReview,
} from './lead-intake-review';

// Provisioning is deliberately outside this test. The operator must provide
// an explicitly authorized, previously empty physical fixture database.
// The suite leaves its fixture for inspection and performs no reset/drop.
const fixtureUrl = process.env.INCONNECT_LIR_PHYSICAL_FIXTURE_URL;
const describePhysical = fixtureUrl ? describe : describe.skip;
const id = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const ws = id(1),
  lead = id(2),
  folio = id(3),
  phone = id(4),
  email = id(5),
  date = id(6),
  type = id(7),
  count = id(8),
  relation = id(9),
  campaign = id(10),
  office = id(11);
const config: LeadIdentityConfiguration = {
  workspaceId: ws,
  objectMetadataId: lead,
  phoneFieldId: phone,
  emailFieldId: email,
  dateFieldId: date,
  typeFieldId: type,
  countFieldId: count,
  newOptionKey: 'value:NEW',
  schemaName: 'lir_fixture',
  tableName: '_lead',
  phoneName: 'phone',
  emailName: 'email',
  matchOnlyPhoneFields: [{ id: office, name: 'office' }],
};
const insertLead = `INSERT INTO lir_fixture._lead(id,"phonePrimaryPhoneCountryCode","phonePrimaryPhoneCallingCode","phonePrimaryPhoneNumber","emailPrimaryEmail",campaign) VALUES($1,'MX','+52',$2,$3,$4)`;

describePhysical(
  'Lead intake physical identity and Folio snapshot boundary',
  () => {
    let source: DataSource;
    let setup: QueryRunner;
    beforeAll(async () => {
      jest.useRealTimers();
      if (!fixtureUrl) throw new Error('Fixture required');
      const url = new URL(fixtureUrl);
      if (!/^\/inconnect_lir_fixture_[a-z0-9_]+$/.test(url.pathname))
        throw new Error('Explicit disposable fixture database required');
      source = new DataSource({
        type: 'postgres',
        url: fixtureUrl,
        synchronize: false,
        migrationsRun: false,
        logging: false,
      });
      await source.initialize();
      const [state] = await source.query(
        `SELECT current_database() AS db, pg_catalog.to_regnamespace('core') IS NULL AND pg_catalog.to_regnamespace('lir_fixture') IS NULL AS empty`,
      );
      if (state.db !== url.pathname.slice(1) || state.empty !== true)
        throw new Error('Fixture must be empty; no reset is performed');
      setup = source.createQueryRunner();
      await setup.connect();
      await setup.startTransaction('READ COMMITTED');
      try {
        await setup.query(`CREATE SCHEMA core; CREATE SCHEMA lir_fixture;
        CREATE TABLE core.workspace(id uuid PRIMARY KEY,"databaseSchema" text);
        CREATE TABLE core."objectMetadata"(id uuid,"workspaceId" uuid,"nameSingular" text,"isActive" boolean,"isSystem" boolean,"isRemote" boolean,PRIMARY KEY(id,"workspaceId"));
        CREATE TABLE core."fieldMetadata"(id uuid,"objectMetadataId" uuid,"workspaceId" uuid,name text,type text,"isActive" boolean,"isSystem" boolean,"isSystemSideEffect" boolean,settings jsonb,"relationTargetObjectMetadataId" uuid,PRIMARY KEY(id,"objectMetadataId","workspaceId"));
        CREATE TABLE core."inconnectCommercialProcess"("workspaceId" uuid,"objectMetadataId" uuid,definition jsonb);
        CREATE TABLE lir_fixture._lead(id uuid PRIMARY KEY,"deletedAt" timestamptz,"phonePrimaryPhoneCountryCode" text,"phonePrimaryPhoneCallingCode" text,"phonePrimaryPhoneNumber" text,"officePrimaryPhoneCountryCode" text,"officePrimaryPhoneCallingCode" text,"officePrimaryPhoneNumber" text,"emailPrimaryEmail" text,campaign text,"date" timestamptz,"count" integer);
        CREATE TABLE core."inconnectMessagingConversation"(id uuid PRIMARY KEY,"workspaceId" uuid,"externalAddressNormalized" text,"linkedRecordObjectMetadataId" uuid,"linkedRecordId" uuid,"createdAt" timestamptz NOT NULL DEFAULT clock_timestamp());
        CREATE TABLE core."inconnectMessagingMessage"(id uuid PRIMARY KEY,"workspaceId" uuid,"conversationId" uuid,direction text,"effectiveInboundAt" timestamptz,"serverReceivedAt" timestamptz);
        CREATE TABLE lir_fixture._folio(id uuid PRIMARY KEY,"leadId" uuid);`);
        await setup.query(
          `INSERT INTO core.workspace VALUES($1,'lir_fixture')`,
          [ws],
        );
        await setup.query(
          `INSERT INTO core."objectMetadata" VALUES($1,$3,'lead',true,false,false),($2,$3,'folio',true,false,false)`,
          [lead, folio, ws],
        );
        for (const [field, object, name, fieldType] of [
          [phone, lead, 'phone', 'PHONES'],
          [office, lead, 'office', 'PHONES'],
          [email, lead, 'email', 'EMAILS'],
          [date, lead, 'date', 'DATE_TIME'],
          [type, lead, 'type', 'SELECT'],
          [count, lead, 'count', 'NUMBER'],
          [campaign, lead, 'campaign', 'TEXT'],
          [relation, folio, 'lead', 'RELATION'],
        ]) {
          await setup.query(
            `INSERT INTO core."fieldMetadata" VALUES($1,$2,$3,$4,$5,true,false,false,$6,$7)`,
            [
              field,
              object,
              ws,
              name,
              fieldType,
              field === relation ? { relationType: 'MANY_TO_ONE' } : null,
              field === relation ? lead : null,
            ],
          );
        }
        await setup.query(
          `INSERT INTO core."inconnectCommercialProcess" VALUES($1,$2,$3)`,
          [ws, lead, { folioObjectId: folio, folioLeadFieldId: relation }],
        );
        await new CreateInconnectLeadIntakeFastInstanceCommand().up(setup);
        await publishLeadIdentity(setup, config);
        await publishFolioAttribution(setup, {
          workspaceId: ws,
          leadObjectId: lead,
          folioObjectId: folio,
          relationFieldId: relation,
          schemaName: 'lir_fixture',
          folioTableName: '_folio',
          leadTableName: '_lead',
          relationColumn: 'leadId',
          attributionFieldIds: [campaign],
        });
        await setup.commitTransaction();
      } catch (error) {
        await setup.rollbackTransaction();
        throw error;
      } finally {
        await setup.release();
      }
    }, 30000);
    afterAll(async () => {
      if (source?.isInitialized) await source.destroy();
    });

    it('serializes concurrent canonical email claims and keeps history after phone replacement', async () => {
      const a = source.createQueryRunner(),
        b = source.createQueryRunner();
      await a.connect();
      await b.connect();
      await a.startTransaction();
      await b.startTransaction();
      try {
        await a.query(insertLead, [
          id(20),
          '5512345678',
          'Buyer@Example.COM',
          'A',
        ]);
        const competing = b
          .query(insertLead, [id(21), '5523456789', ' buyer@example.com ', 'B'])
          .then(
            () => null,
            (error: unknown) => error,
          );
        await a.commitTransaction();
        expect(await competing).toMatchObject({ code: '23505' });
        await b.rollbackTransaction();
        await source.query(
          `UPDATE lir_fixture._lead SET "officePrimaryPhoneCountryCode"='MX',"officePrimaryPhoneCallingCode"='+52',"officePrimaryPhoneNumber"='5512345678',"phonePrimaryPhoneNumber"='5534567890' WHERE id=$1`,
          [id(20)],
        );
        expect(
          await resolveLeadIdentity(
            source.manager,
            config,
            parseInconnectPhoneIdentity('+525512345678'),
            undefined,
          ),
        ).toEqual({ state: 'UNIQUE', recordId: id(20) });
        await source.query(
          `UPDATE lir_fixture._lead SET "officePrimaryPhoneNumber"=NULL WHERE id=$1`,
          [id(20)],
        );
        expect(
          await resolveLeadIdentity(
            source.manager,
            config,
            parseInconnectPhoneIdentity('+525512345678'),
            undefined,
          ),
        ).toEqual({ state: 'HISTORICAL' });
        expect(
          await resolveLeadIdentity(
            source.manager,
            config,
            parseInconnectPhoneIdentity('+525512345678'),
            'buyer@example.com',
          ),
        ).toEqual({ state: 'UNIQUE', recordId: id(20) });
        await expect(
          source.query(insertLead, [
            id(22),
            '5512345678',
            'different@example.com',
            'C',
          ]),
        ).rejects.toMatchObject({ code: '23505' });
      } finally {
        if (a.isTransactionActive) await a.rollbackTransaction();
        if (b.isTransactionActive) await b.rollbackTransaction();
        await a.release();
        await b.release();
      }
    });

    it('freezes each Folio from a consistent Lead version and leaves an unlinked Folio empty', async () => {
      await source.query(`INSERT INTO lir_fixture._folio VALUES($1,$2)`, [
        id(30),
        id(20),
      ]);
      const a = source.createQueryRunner(),
        b = source.createQueryRunner();
      await a.connect();
      await b.connect();
      await a.startTransaction();
      await b.startTransaction();
      try {
        await a.query(`UPDATE lir_fixture._lead SET campaign='B' WHERE id=$1`, [
          id(20),
        ]);
        const capture = b.query(
          `INSERT INTO lir_fixture._folio VALUES($1,$2)`,
          [id(31), id(20)],
        );
        await a.commitTransaction();
        await capture;
        await b.commitTransaction();
      } finally {
        if (a.isTransactionActive) await a.rollbackTransaction();
        if (b.isTransactionActive) await b.rollbackTransaction();
        await a.release();
        await b.release();
      }
      await source.query(`INSERT INTO lir_fixture._folio VALUES($1,NULL)`, [
        id(32),
      ]);
      const rows = await source.query(
        `SELECT attribution FROM core."inconnectFolioAttribution" ORDER BY "folioRecordId"`,
      );
      expect(rows).toEqual([
        { attribution: { [campaign]: 'A' } },
        { attribution: { [campaign]: 'B' } },
        { attribution: {} },
      ]);
    });

    it('rolls back both an identity change and its causal intake event and rejects event replay', async () => {
      const transaction = source.createQueryRunner();
      await transaction.connect();
      await transaction.startTransaction();
      const eventId = id(40);
      const append = `INSERT INTO core."inconnectLeadIntakeEvent" ("workspaceId","objectMetadataId","recordId",source,"eventId","occurredAt","receivedAt","timestampSource",classification,"profileApplied","completedAtIntake",attribution) VALUES($1,$2,$3,'META',$4,'2026-12-21T01:00:00Z','2026-12-21T01:01:00Z','SUBMITTED_AT','REENTRY',true,false,NULL)`;
      try {
        await transaction.query(
          `UPDATE lir_fixture._lead SET "phonePrimaryPhoneNumber"='5545678901' WHERE id=$1`,
          [id(20)],
        );
        await transaction.query(append, [ws, lead, id(20), eventId]);
        await transaction.rollbackTransaction();
      } finally {
        if (transaction.isTransactionActive)
          await transaction.rollbackTransaction();
        await transaction.release();
      }
      expect(
        await resolveLeadIdentity(
          source.manager,
          config,
          parseInconnectPhoneIdentity('+525534567890'),
          undefined,
        ),
      ).toEqual({ state: 'UNIQUE', recordId: id(20) });
      expect(
        await source.query(
          `SELECT "eventId" FROM core."inconnectLeadIntakeEvent" WHERE "eventId"=$1`,
          [eventId],
        ),
      ).toEqual([]);
      await source.query(append, [ws, lead, id(20), eventId]);
      await expect(
        source.query(append, [ws, lead, id(20), eventId]),
      ).rejects.toMatchObject({ code: '23505' });
    });

    it('protects a previously linked historical Conversation before and after durable review publication', async () => {
      const recordId = id(50),
        conversationId = id(51),
        firstMessage = id(52),
        laterMessage = id(53);
      await source.query(insertLead, [
        recordId,
        '5567890123',
        'historical@example.com',
        'Original',
      ]);
      await source.query(
        `INSERT INTO core."inconnectMessagingConversation" (id,"workspaceId","externalAddressNormalized","linkedRecordObjectMetadataId","linkedRecordId") VALUES($1,$2,'+5215567890123',$3,$4)`,
        [conversationId, ws, lead, recordId],
      );
      const appendInbound = `INSERT INTO core."inconnectMessagingMessage" VALUES($1,$2,$3,'INBOUND',clock_timestamp(),clock_timestamp())`;
      await source.query(appendInbound, [firstMessage, ws, conversationId]);
      const allowed = async (operation: 'read' | 'send' = 'read') => {
        const [row] = await source.query(
          `SELECT (${linkedIntakeIdentityGuardSql('conversation', operation)}) AS allowed FROM core."inconnectMessagingConversation" conversation WHERE id=$1`,
          [conversationId],
        );
        return row.allowed;
      };
      expect(await allowed()).toBe(true);
      await source.query(
        `UPDATE lir_fixture._lead SET "phonePrimaryPhoneNumber"='5567890124',"emailPrimaryEmail"='changed@example.com' WHERE id=$1`,
        [recordId],
      );
      expect(await allowed()).toBe(true);
      expect(await allowed('send')).toBe(false);
      await source.query(appendInbound, [laterMessage, ws, conversationId]);
      expect(await allowed()).toBe(false);
      await recordWhatsAppIntakeReview(
        source.manager,
        {
          workspaceId: ws,
          objectMetadataId: lead,
          messageId: laterMessage,
          conversationId,
        },
        'LINKED_IDENTITY_REVIEW',
      );
      // Independent confirmation of the original contact's number does not
      // silently release messages admitted during a historical-identity review.
      await source.query(
        `UPDATE lir_fixture._lead SET "phonePrimaryPhoneNumber"='5567890123' WHERE id=$1`,
        [recordId],
      );
      expect(await allowed()).toBe(false);
      const [persisted] = await source.query(
        `SELECT "linkedRecordId", (SELECT count(*)::int FROM core."inconnectMessagingMessage" m WHERE m."workspaceId"=c."workspaceId" AND m."conversationId"=c.id) AS messages FROM core."inconnectMessagingConversation" c WHERE c.id=$1`,
        [conversationId],
      );
      expect(persisted).toEqual({ linkedRecordId: recordId, messages: 2 });
    });

    it('serializes distinct intake receipts and rolls back a concurrent replay of the same receipt with its increment', async () => {
      const recordId = id(60);
      await source.query(insertLead, [
        recordId,
        '5570123456',
        'counter@example.com',
        'A',
      ]);
      const scope = { workspaceId: ws, objectMetadataId: lead, recordId };
      const apply = async (runner: QueryRunner, eventId: string) => {
        await lockLeadIdentityTable(runner, config);
        const [row] = await runner.query(
          'SELECT "count"::text AS counter FROM lir_fixture._lead WHERE id=$1 FOR UPDATE',
          [recordId],
        );
        const count = await nextLeadReentryCount(runner, scope, row.counter);
        expect(count).not.toBeNull();
        await runner.query(
          'UPDATE lir_fixture._lead SET "count"=$1 WHERE id=$2',
          [count, recordId],
        );
        await appendLeadIntakeEvent(runner, {
          ...scope,
          event: {
            source: 'META',
            id: eventId,
            occurredAt: '2026-12-21T10:00:00.123456Z',
            receivedAt: '2026-12-21T10:00:01.123456Z',
            timestampSource: 'SUBMITTED_AT',
          },
          classification: 'REENTRY',
          profileApplied: true,
          attribution: null,
        });
      };
      const pair = async (
        firstId: string,
        secondId: string,
        duplicate: boolean,
      ) => {
        const a = source.createQueryRunner(),
          b = source.createQueryRunner();
        await a.connect();
        await b.connect();
        await a.startTransaction();
        await b.startTransaction();
        try {
          await apply(a, firstId);
          const competing = apply(b, secondId).then(
            () => null,
            (error: unknown) => error,
          );
          await a.commitTransaction();
          const outcome = await competing;
          if (duplicate) {
            expect(outcome).toMatchObject({ code: '23505' });
            await b.rollbackTransaction();
          } else {
            expect(outcome).toBeNull();
            await b.commitTransaction();
          }
        } finally {
          if (a.isTransactionActive) await a.rollbackTransaction();
          if (b.isTransactionActive) await b.rollbackTransaction();
          await a.release();
          await b.release();
        }
      };
      await pair(id(61), id(62), false);
      await pair(id(63), id(63), true);
      const [row] = await source.query(
        `SELECT "count",(SELECT count(*)::int FROM core."inconnectLeadIntakeEvent" WHERE "workspaceId"=$2 AND "objectMetadataId"=$3 AND "recordId"=$1) AS events FROM lir_fixture._lead WHERE id=$1`,
        [recordId, ws, lead],
      );
      expect(row).toEqual({ count: 3, events: 3 });
    });

    it('shares the same physical phone lock between a first WhatsApp intake and a concurrent Meta intake boundary', async () => {
      const canonical = parseInconnectPhoneIdentity('+525570123457');
      if (!canonical) throw new Error('Invalid fixture phone');
      const recordId = id(70),
        scope = { workspaceId: ws, objectMetadataId: lead, recordId };
      const a = source.createQueryRunner(),
        b = source.createQueryRunner();
      await a.connect();
      await b.connect();
      await a.startTransaction();
      await b.startTransaction();
      try {
        const lock = async (runner: QueryRunner) => {
          await lockInconnectPhoneIdentity(
            runner,
            ws,
            lead,
            canonical.canonicalIdentity,
          );
          await lockLeadIdentityTable(runner, config);
        };
        await lock(a);
        expect(
          await resolveLeadIdentity(a, config, canonical, undefined),
        ).toEqual({ state: 'NO_MATCH' });
        await a.query(insertLead, [
          recordId,
          canonical.nationalNumber,
          null,
          'WhatsApp',
        ]);
        await a.query('UPDATE lir_fixture._lead SET "count"=0 WHERE id=$1', [
          recordId,
        ]);
        await appendLeadIntakeEvent(a, {
          ...scope,
          event: {
            source: 'WHATSAPP',
            id: id(71),
            occurredAt: '2026-12-21T10:00:00Z',
            receivedAt: '2026-12-21T10:00:01Z',
            timestampSource: 'SUBMITTED_AT',
          },
          classification: 'NEW',
          profileApplied: true,
          attribution: null,
        });
        const meta = (async () => {
          await lock(b);
          expect(
            await resolveLeadIdentity(
              b,
              config,
              canonical,
              'meta-physical@example.com',
            ),
          ).toEqual({ state: 'UNIQUE', recordId });
          const [row] = await b.query(
            'SELECT "count"::text AS counter FROM lir_fixture._lead WHERE id=$1 FOR UPDATE',
            [recordId],
          );
          const next = await nextLeadReentryCount(b, scope, row.counter);
          await b.query(
            'UPDATE lir_fixture._lead SET "count"=$1,"emailPrimaryEmail"=$2 WHERE id=$3',
            [next, 'meta-physical@example.com', recordId],
          );
          await appendLeadIntakeEvent(b, {
            ...scope,
            event: {
              source: 'META',
              id: id(72),
              occurredAt: '2026-12-21T10:00:02Z',
              receivedAt: '2026-12-21T10:00:03Z',
              timestampSource: 'SUBMITTED_AT',
            },
            classification: 'REENTRY',
            profileApplied: true,
            attribution: null,
          });
        })();
        await a.commitTransaction();
        await meta;
        await b.commitTransaction();
      } finally {
        if (a.isTransactionActive) await a.rollbackTransaction();
        if (b.isTransactionActive) await b.rollbackTransaction();
        await a.release();
        await b.release();
      }
      const [row] = await source.query(
        'SELECT "count" FROM lir_fixture._lead WHERE id=$1',
        [recordId],
      );
      expect(row).toEqual({ count: 1 });
      expect(
        await resolveLeadIdentity(
          source.manager,
          config,
          canonical,
          'meta-physical@example.com',
        ),
      ).toEqual({ state: 'UNIQUE', recordId });
    });

    it('rejects a competing phone and email replacement across different Leads without losing either original record', async () => {
      await source.query(insertLead, [
        id(80),
        '5570123458',
        'first-identity@example.com',
        'A',
      ]);
      await source.query(insertLead, [
        id(81),
        '5570123459',
        'second-identity@example.com',
        'B',
      ]);
      const a = source.createQueryRunner(),
        b = source.createQueryRunner();
      await a.connect();
      await b.connect();
      await a.startTransaction();
      await b.startTransaction();
      try {
        const replace = `UPDATE lir_fixture._lead SET "phonePrimaryPhoneNumber"='5570123460',"emailPrimaryEmail"='new-identity@example.com' WHERE id=$1`;
        await a.query(replace, [id(80)]);
        const competing = b.query(replace, [id(81)]).then(
          () => null,
          (error: unknown) => error,
        );
        await a.commitTransaction();
        expect(await competing).toMatchObject({ code: '23505' });
        await b.rollbackTransaction();
      } finally {
        if (a.isTransactionActive) await a.rollbackTransaction();
        if (b.isTransactionActive) await b.rollbackTransaction();
        await a.release();
        await b.release();
      }
      expect(
        await resolveLeadIdentity(
          source.manager,
          config,
          parseInconnectPhoneIdentity('+525570123460'),
          'new-identity@example.com',
        ),
      ).toEqual({ state: 'UNIQUE', recordId: id(80) });
      expect(
        await resolveLeadIdentity(
          source.manager,
          config,
          parseInconnectPhoneIdentity('+525570123459'),
          'second-identity@example.com',
        ),
      ).toEqual({ state: 'UNIQUE', recordId: id(81) });
      expect(
        await resolveLeadIdentity(
          source.manager,
          config,
          parseInconnectPhoneIdentity('+525570123460'),
          'second-identity@example.com',
        ),
      ).toEqual({ state: 'CONFLICT' });
    });
  },
);
