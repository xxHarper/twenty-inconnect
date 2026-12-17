import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';

import { DataSource, type EntityManager } from 'typeorm';
import { z } from 'zod';

import { type UserWorkspaceAuthContext } from 'src/engine/core-modules/auth/types/workspace-auth-context.type';
import { SecretEncryptionService } from 'src/engine/core-modules/secret-encryption/secret-encryption.service';
import { metaBillingEvidenceSchema } from 'src/modules/inconnect-messaging/accounting/meta-billing-evidence';
import { moneyCurrency } from 'src/modules/inconnect-messaging/accounting/messaging-money';
import { messagingConnectionTable } from 'src/modules/inconnect-messaging/channels/messaging-channel-scope';
import {
  MetaGraphClient,
  metaGraphUrl,
  readMetaJson,
} from 'src/modules/inconnect-messaging/providers/meta/meta-graph-client';
import {
  decryptMetaApplication,
  metaApplicationTable,
  type MetaApplicationRow,
} from 'src/modules/inconnect-messaging/providers/meta/meta-whatsapp-configuration';
import {
  metaId,
  metaSenderCredentials,
} from 'src/modules/inconnect-messaging/providers/meta/meta-whatsapp-identity';
import { InconnectMessagingAuthorizationService } from 'src/modules/inconnect-messaging/services/inconnect-messaging-authorization.service';

const currencyResponse = z.object({ id: metaId, currency: moneyCurrency });
const conflictEvidence = z.object({
  kind: z.literal('META_GRAPH_WABA_CURRENCY_CONFLICT'),
  accountId: metaId,
});

type BillingTarget = MetaApplicationRow & {
  wabaId: string;
  phoneNumberId: string;
  billing: unknown;
};

@Injectable()
export class MetaBillingEvidenceService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly authorization: InconnectMessagingAuthorizationService,
    private readonly encryption: SecretEncryptionService,
    private readonly graph: MetaGraphClient,
  ) {}

  async attestCurrency(auth: UserWorkspaceAuthContext, connectionId: string) {
    await this.requireManage(auth);
    const workspaceId = auth.workspace.id;
    const target = await this.loadTarget(
      this.dataSource.manager,
      workspaceId,
      connectionId,
    );
    const { currency, observedAt } = await this.readCurrency(target);

    return this.dataSource.transaction('READ COMMITTED', async (manager) => {
      const current = await this.loadTarget(
        manager,
        workspaceId,
        connectionId,
        true,
      );
      await this.requireManage(auth);

      if (
        current.appId !== target.appId ||
        current.revision !== target.revision ||
        current.wabaId !== target.wabaId ||
        current.phoneNumberId !== target.phoneNumberId ||
        current.graphVersion !== target.graphVersion ||
        current.encryptedCredentials !== target.encryptedCredentials
      ) {
        throw new ConflictException(
          'Meta billing target changed during verification',
        );
      }

      const accreditation = metaBillingEvidenceSchema.parse({
        kind: 'META_GRAPH_WABA_CURRENCY',
        accountId: current.wabaId,
        currency,
        graphVersion: current.graphVersion,
        observedAt,
        recordedByWorkspaceMemberId: auth.workspaceMemberId,
      });
      const conflict = conflictEvidence.safeParse(current.billing);
      if (conflict.success && conflict.data.accountId === current.wabaId) {
        return { status: 'CONFLICT' as const };
      }
      const previous = metaBillingEvidenceSchema.safeParse(current.billing);
      if (previous.success && previous.data.accountId === current.wabaId) {
        if (previous.data.currency === currency) {
          return {
            status: 'VERIFIED' as const,
            currency,
            observedAt: previous.data.observedAt,
          };
        }

        await this.store(manager, workspaceId, connectionId, current.wabaId, {
          kind: 'META_GRAPH_WABA_CURRENCY_CONFLICT',
          accountId: current.wabaId,
          previous: previous.data,
          differing: accreditation,
        });

        return { status: 'CONFLICT' as const };
      }

      if (current.billing !== null && !previous.success && !conflict.success) {
        throw new ConflictException(
          'Existing Meta billing evidence is invalid',
        );
      }

      await this.store(
        manager,
        workspaceId,
        connectionId,
        current.wabaId,
        accreditation,
      );

      return {
        status: 'VERIFIED' as const,
        currency,
        observedAt: accreditation.observedAt,
      };
    });
  }

  private async requireManage(auth: UserWorkspaceAuthContext) {
    if (!(await this.authorization.canManageMessagingPricing(auth))) {
      throw new ForbiddenException();
    }
  }

  private async loadTarget(
    manager: EntityManager,
    workspaceId: string,
    connectionId: string,
    locked = false,
  ) {
    const rows = await manager.query<BillingTarget[]>(
      `SELECT app.*, sender."externalAccountIdentifier" AS "wabaId",
           sender."providerSenderOrServiceIdentifier" AS "phoneNumberId",
           to_jsonb(sender)->'metaBillingEvidence' AS billing
       FROM ${messagingConnectionTable} sender
       JOIN ${metaApplicationTable} app
         ON app."workspaceId"=sender."workspaceId" AND app."appId"=sender."metaAppId"
       WHERE sender."workspaceId"=$1 AND sender.id=$2 AND sender.provider='META'
         AND sender.channel='WHATSAPP'
       ${locked ? 'FOR UPDATE OF sender FOR SHARE OF app' : ''}`,
      [workspaceId, connectionId],
    );

    if (rows.length !== 1) throw new NotFoundException();

    return rows[0];
  }

  private async readCurrency(target: BillingTarget) {
    try {
      const credentials = metaSenderCredentials.parse({
        ...decryptMetaApplication(this.encryption, target),
        appId: target.appId,
        graphVersion: target.graphVersion,
        wabaId: target.wabaId,
        phoneNumberId: target.phoneNumberId,
      });
      const url = metaGraphUrl(credentials, credentials.wabaId);
      url.searchParams.set('fields', 'currency');

      // Account accreditation is an explicit operation before opening the write transaction.
      const response = await this.graph.request(url, credentials, {
        method: 'GET',
      });
      if (!response.ok) throw new Error('Provider currency was unavailable');
      const result = currencyResponse.parse(await readMetaJson(response));
      if (result.id !== credentials.wabaId)
        throw new Error('Provider account mismatch');

      return {
        currency: result.currency,
        observedAt: new Date().toISOString(),
      };
    } catch {
      throw new ServiceUnavailableException(
        'Meta billing currency could not be accredited',
      );
    }
  }

  private async store(
    manager: EntityManager,
    workspaceId: string,
    connectionId: string,
    accountId: string,
    evidence: object,
  ) {
    const rows = await manager.query<{ id: string }[]>(
      `WITH written AS (
         UPDATE ${messagingConnectionTable}
         SET "metaBillingEvidence"=$4::jsonb
         WHERE "workspaceId"=$1 AND id=$2 AND "externalAccountIdentifier"=$3
           AND provider='META' AND channel='WHATSAPP' RETURNING id
       ) SELECT id FROM written`,
      [workspaceId, connectionId, accountId, JSON.stringify(evidence)],
    );
    if (rows.length !== 1)
      throw new ConflictException('Meta billing target changed');
  }
}
