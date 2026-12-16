import { Injectable, type OnModuleInit } from '@nestjs/common';

import { z } from 'zod';

import {
  getInconnectMessagingAllowedMimeTypesForType,
  getInconnectMessagingOutboundMaximumBytes,
} from 'src/modules/inconnect-messaging/constants/inconnect-messaging-media-policy.constant';
import { InconnectMessagingProviderRegistry } from 'src/modules/inconnect-messaging/providers/messaging-provider-registry';
import {
  type InconnectMessagingDispatchRequest,
  type InconnectMessagingDispatchResult,
  type InconnectMessagingMediaRetrievalRequest,
  type InconnectMessagingMediaRetrievalResult,
  type InconnectMessagingProvider,
  type InconnectMessagingTemplateCatalogRequest,
} from 'src/modules/inconnect-messaging/providers/messaging-provider';
import {
  MetaGraphClient,
  metaGraphUrl,
  metaMediaUrl,
  readMetaBytes,
  readMetaJson,
} from 'src/modules/inconnect-messaging/providers/meta/meta-graph-client';
import {
  canonicalMetaPhone,
  META_WHATSAPP_PROVIDER_KEY,
  metaCallbackKey,
  metaId,
  metaSenderCredentials,
  metaWamid,
  type MetaSenderCredentials,
} from 'src/modules/inconnect-messaging/providers/meta/meta-whatsapp-identity';
import { readMetaVCard } from 'src/modules/inconnect-messaging/providers/meta/meta-whatsapp-contacts';
import {
  listMetaTemplates,
  metaTemplatePayload,
} from 'src/modules/inconnect-messaging/providers/meta/meta-whatsapp-templates';
import { InconnectMessagingProviderMediaDeliveryService } from 'src/modules/inconnect-messaging/services/inconnect-messaging-provider-media-delivery.service';

const mediaTypes = {
  IMAGE: ['image/jpeg', 'image/png'],
  AUDIO: ['audio/aac', 'audio/amr', 'audio/mpeg', 'audio/mp4'],
  VIDEO: ['video/mp4'],
  DOCUMENT: getInconnectMessagingAllowedMimeTypesForType('DOCUMENT').filter(
    (mime) => !mime.includes('vcard'),
  ),
  STICKER: ['image/webp'],
  CONTACT: getInconnectMessagingAllowedMimeTypesForType('CONTACT'),
};

const captionTypes = ['IMAGE', 'VIDEO', 'DOCUMENT'] as const;
const accepted = z.object({ messages: z.tuple([z.object({ id: metaWamid })]) });
const rejection = z.object({
  error: z.object({
    code: z.number().int(),
    is_transient: z.boolean().optional(),
  }),
});
const upload = z.object({ id: metaId });
const downloadedMedia = upload.extend({
  url: z.string().max(4096),
  mime_type: z.string(),
  file_size: z.number().int().positive(),
});

const beforeSubmit = (code: string): InconnectMessagingDispatchResult => ({
  kind: 'FAILED_BEFORE_SUBMIT',
  error: { code, retryable: false, message: 'Meta message preparation failed' },
});

@Injectable()
export class MetaWhatsappMessagingProvider
  implements InconnectMessagingProvider, OnModuleInit
{
  readonly key = META_WHATSAPP_PROVIDER_KEY;
  readonly capabilities = [
    'DISPATCH_FREEFORM',
    'DISPATCH_MEDIA',
    'DISPATCH_TEMPLATE',
    'NORMALIZE_WEBHOOK',
    'RETRIEVE_MEDIA',
    'SYNCHRONIZE_TEMPLATES',
  ] as const;

  readonly outboundMediaCapabilities = {
    maximumAttachments: 1,
    supportedMimeTypesByType: mediaTypes,
    captionSupportedTypes: captionTypes,
  };

  constructor(
    private readonly registry: InconnectMessagingProviderRegistry,
    private readonly graph: MetaGraphClient,
    private readonly mediaDelivery: InconnectMessagingProviderMediaDeliveryService,
  ) {}

  onModuleInit() {
    this.registry.register(this);
  }

  async dispatch(
    request: InconnectMessagingDispatchRequest,
  ): Promise<InconnectMessagingDispatchResult> {
    const parsed = metaSenderCredentials.safeParse(request.credentials);
    const destination = canonicalMetaPhone(request.externalAddressNormalized);
    if (
      !parsed.success ||
      destination === null ||
      !z.uuid().safeParse(request.messageId).success
    ) {
      return beforeSubmit('INVALID_META_CONFIGURATION');
    }

    const credentials = parsed.data;
    let content;
    try {
      content = await this.prepareContent(request, credentials);
    } catch {
      return beforeSubmit('META_MEDIA_PREPARATION_FAILED');
    }
    if (content === null) return beforeSubmit('UNSUPPORTED_CONTENT');

    const waId = request.externalTransportAddress;
    const to =
      waId !== undefined &&
      waId !== null &&
      /^[1-9][0-9]{6,15}$/.test(waId) &&
      canonicalMetaPhone(waId) === destination
        ? waId
        : destination.slice(1);

    try {
      const response = await this.graph.request(
        metaGraphUrl(credentials, `${credentials.phoneNumberId}/messages`),
        credentials,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            messaging_product: 'whatsapp',
            recipient_type: 'individual',
            to,
            biz_opaque_callback_data: metaCallbackKey(
              request.messageId,
              credentials.appSecret,
            ),
            ...content,
          }),
        },
      );
      const body = await readMetaJson(response);

      if (response.ok) {
        const result = accepted.safeParse(body);
        if (result.success)
          return {
            kind: 'ACCEPTED',
            providerMessageId: result.data.messages[0].id,
            awaitDeliveryStatus: true,
          };
      }

      const rejected = rejection.safeParse(body);
      if (
        [400, 401, 403, 404].includes(response.status) &&
        rejected.success &&
        !rejected.data.error.is_transient
      ) {
        return {
          kind: 'REJECTED_DEFINITIVE',
          error: {
            code: 'META_REJECTED',
            retryable: false,
            message: 'Meta rejected the message',
          },
        };
      }
    } catch {
      // The request may have reached Meta.
    }

    return { kind: 'UNKNOWN' };
  }

  async listTemplates({
    credentials,
  }: InconnectMessagingTemplateCatalogRequest) {
    return listMetaTemplates(
      this.graph,
      metaSenderCredentials.parse(credentials),
    );
  }

  async retrieveMedia(
    request: InconnectMessagingMediaRetrievalRequest,
  ): Promise<InconnectMessagingMediaRetrievalResult> {
    const parsed = metaSenderCredentials.safeParse(request.credentials);
    const securityFailure = {
      kind: 'DEFINITIVE_FAILURE',
      code: 'SECURITY_VALIDATION_FAILED',
    } as const;
    const mimeFailure = {
      kind: 'DEFINITIVE_FAILURE',
      code: 'MIME_MISMATCH',
    } as const;
    const sizeFailure = {
      kind: 'DEFINITIVE_FAILURE',
      code: 'SIZE_LIMIT_EXCEEDED',
    } as const;
    if (
      !parsed.success ||
      !metaId.safeParse(request.providerMediaLocator).success ||
      !metaWamid.safeParse(request.providerMessageId).success
    )
      return securityFailure;

    const credentials = parsed.data;
    const metadataUrl = metaGraphUrl(credentials, request.providerMediaLocator);
    metadataUrl.searchParams.set('phone_number_id', credentials.phoneNumberId);
    try {
      const response = await this.graph.request(metadataUrl, credentials);
      if (response.status === 404 || response.status === 410) {
        return {
          kind: 'DEFINITIVE_FAILURE',
          code: 'PROVIDER_MEDIA_UNAVAILABLE',
        };
      }
      if (!response.ok) throw new Error('Meta media metadata unavailable');

      const meta = downloadedMedia.safeParse(await readMetaJson(response));
      if (!meta.success || meta.data.id !== request.providerMediaLocator)
        return securityFailure;
      if (meta.data.mime_type.toLowerCase() !== request.declaredMimeType)
        return mimeFailure;
      if (meta.data.file_size > request.maximumBytes) return sizeFailure;
      const url = metaMediaUrl(meta.data.url);
      if (url === null) return securityFailure;

      const download = await this.graph.request(url, credentials);
      if (!download.ok) throw new Error('Meta media download unavailable');
      const mimeType = download.headers
        .get('content-type')
        ?.split(';')[0]
        .trim()
        .toLowerCase();
      if (mimeType !== request.declaredMimeType) return mimeFailure;

      const content = await readMetaBytes(download, request.maximumBytes);
      if (content === null) return sizeFailure;
      if (content.length !== meta.data.file_size) return securityFailure;
      return { kind: 'SUCCESS', content, mimeType };
    } catch {
      return { kind: 'RETRYABLE_FAILURE', code: 'PROVIDER_UNAVAILABLE' };
    }
  }

  private async prepareContent(
    request: InconnectMessagingDispatchRequest,
    credentials: MetaSenderCredentials,
  ) {
    const { content } = request;
    if (content.kind === 'FREEFORM_TEXT') {
      return content.body.trim() && content.body.length <= 4096
        ? { type: 'text', text: { body: content.body } }
        : null;
    }

    if (content.kind === 'TEMPLATE') {
      const template = metaTemplatePayload(
        content.templateProviderReference,
        content.variables,
      );
      return template === null ? null : { type: 'template', template };
    }

    const [attachment] = content.attachments;
    if (
      content.attachments.length !== 1 ||
      attachment === undefined ||
      !mediaTypes[attachment.type].some(
        (mime) => mime === attachment.mimeType,
      ) ||
      attachment.size <= 0 ||
      attachment.size >
        getInconnectMessagingOutboundMaximumBytes(attachment.type) ||
      (content.body.length > 0 &&
        (!captionTypes.some((type) => type === attachment.type) ||
          content.body.length > 1024))
    )
      return null;

    const contentBytes = await this.mediaDelivery.readForDispatch({
      workspaceId: request.workspaceId,
      providerConnectionId: request.providerConnectionId,
      messageId: request.messageId,
      attachment,
    });
    if (attachment.type === 'CONTACT') {
      const contacts = readMetaVCard(contentBytes);
      return contacts === null ? null : { type: 'contacts', contacts };
    }
    const form = new FormData();
    form.set('messaging_product', 'whatsapp');
    form.set('type', attachment.mimeType);
    form.set(
      'file',
      new Blob([Uint8Array.from(contentBytes)], { type: attachment.mimeType }),
      attachment.safeFilename,
    );
    const response = await this.graph.request(
      metaGraphUrl(credentials, `${credentials.phoneNumberId}/media`),
      credentials,
      { method: 'POST', body: form },
    );
    if (!response.ok) throw new Error('Meta media upload unavailable');
    const { id } = upload.parse(await readMetaJson(response));
    const type = attachment.type.toLowerCase();

    return {
      type,
      [type]: {
        id,
        ...(content.body.length === 0 ? {} : { caption: content.body }),
        ...(type === 'document' ? { filename: attachment.safeFilename } : {}),
      },
    };
  }
}
