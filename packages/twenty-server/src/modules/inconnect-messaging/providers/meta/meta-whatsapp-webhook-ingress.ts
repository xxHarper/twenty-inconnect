import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';

import { isUtf8 } from 'node:buffer';

import { DataSource } from 'typeorm';
import { z } from 'zod';

import { SecretEncryptionService } from 'src/engine/core-modules/secret-encryption/secret-encryption.service';
import { messagingConnectionTable } from 'src/modules/inconnect-messaging/channels/messaging-channel-scope';
import { type InconnectMessagingProviderConnectionEntity } from 'src/modules/inconnect-messaging/entities/provider-connection.entity';
import { InconnectMessagingWebhookException } from 'src/modules/inconnect-messaging/exceptions/inconnect-messaging-webhook.exception';
import {
  decryptMetaApplication,
  metaApplicationTable,
  type MetaApplicationRow,
} from 'src/modules/inconnect-messaging/providers/meta/meta-whatsapp-configuration';
import {
  verifyMetaSignature,
  verifyMetaToken,
} from 'src/modules/inconnect-messaging/providers/meta/meta-whatsapp-identity';
import { normalizeMetaWebhook } from 'src/modules/inconnect-messaging/providers/meta/meta-whatsapp-webhook';
import { InconnectMessagingWebhookReceiptService } from 'src/modules/inconnect-messaging/services/inconnect-messaging-webhook-receipt.service';

const challengeSchema = z.object({
  'hub.mode': z.literal('subscribe'),
  'hub.verify_token': z.string().min(1).max(256),
  'hub.challenge': z.string().regex(/^[0-9]{1,64}$/),
});

@Injectable()
export class MetaWhatsappWebhookIngress {
  constructor(
    private readonly dataSource: DataSource,
    private readonly encryption: SecretEncryptionService,
    private readonly receipts: InconnectMessagingWebhookReceiptService,
  ) {}

  async challenge(routingKey: string, query: unknown): Promise<string> {
    const input = challengeSchema.safeParse(query);
    if (!input.success) throw new ForbiddenException();

    const { secrets } = await this.resolveApp(routingKey);
    if (!verifyMetaToken(input.data['hub.verify_token'], secrets.verifyToken))
      throw new ForbiddenException();

    return input.data['hub.challenge'];
  }

  async accept(
    routingKey: string,
    rawBody: Buffer,
    signature: string,
    receivedAt: Date,
  ): Promise<void> {
    const { app, secrets } = await this.resolveApp(routingKey);
    if (!verifyMetaSignature(rawBody, signature, secrets.appSecret))
      throw new ForbiddenException();
    if (!isUtf8(rawBody)) throw new BadRequestException();

    let batches;
    try {
      batches = normalizeMetaWebhook(
        JSON.parse(rawBody.toString('utf8')),
        receivedAt,
        secrets.appSecret,
      );
    } catch {
      throw new BadRequestException('Invalid Meta webhook payload');
    }

    for (const { wabaId, phoneNumberId, events } of batches) {
      if (events.length === 0) continue;

      const rows = await this.dataSource.query<
        InconnectMessagingProviderConnectionEntity[]
      >(
        `SELECT * FROM ${messagingConnectionTable}
          WHERE "workspaceId" = $1 AND "metaAppId" = $2 AND "externalAccountIdentifier" = $3
            AND "providerSenderOrServiceIdentifier" = $4 AND provider = 'META' AND channel = 'WHATSAPP'
          LIMIT 2`,
        [app.workspaceId, app.appId, wabaId, phoneNumberId],
      );
      if (rows.length > 1) throw new ServiceUnavailableException();
      const [connection] = rows;
      // A WABA subscription can include senders outside this installation.
      if (connection === undefined) continue;

      for (const event of events) {
        if (event.kind === 'UNSUPPORTED') continue;
        const { serverReceivedAt: _arrival, ...fact } = event;
        const eventIdentity =
          fact.kind === 'INBOUND_MESSAGE'
            ? {
                ...fact,
                effectiveInboundAt: fact.providerOccurredAt,
                timestampSource: undefined,
              }
            : { ...fact, localMessageIdHint: undefined };

        try {
          await this.receipts.persistAndRequestProcessing({
            workspaceId: app.workspaceId,
            providerConnectionId: connection.id,
            rawBody: JSON.stringify(eventIdentity),
            firstReceivedAt: receivedAt,
            normalizedWebhook: event,
            verifiedConnection: connection,
            revalidateTransport: async (manager) => {
              const [current] = await manager.query<{ revision: string }[]>(
                `SELECT revision FROM ${metaApplicationTable}
                  WHERE "appId" = $1 AND "workspaceId" = $2 AND "routingKey" = $3
                    AND "encryptedCredentials" = $4 FOR SHARE`,
                [
                  app.appId,
                  app.workspaceId,
                  app.routingKey,
                  app.encryptedCredentials,
                ],
              );
              if (current?.revision !== app.revision)
                throw new ServiceUnavailableException();
            },
          });
        } catch (error) {
          if (
            !(
              error instanceof InconnectMessagingWebhookException &&
              error.category === 'CONNECTION_DISABLED'
            )
          )
            throw error;
        }
      }
    }
  }

  private async resolveApp(routingKey: string) {
    if (!z.uuid().safeParse(routingKey).success) throw new NotFoundException();

    const [app] = await this.dataSource.query<MetaApplicationRow[]>(
      `SELECT * FROM ${metaApplicationTable} WHERE "routingKey" = $1`,
      [routingKey],
    );
    if (app === undefined) throw new NotFoundException();

    try {
      return { app, secrets: decryptMetaApplication(this.encryption, app) };
    } catch {
      throw new ServiceUnavailableException();
    }
  }
}
