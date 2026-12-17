import { Module } from '@nestjs/common';

import { CommunicationChannelModule } from 'src/engine/core-modules/inconnect-communication-channel/communication-channel.module';
import { MessagingChannelsController } from 'src/modules/inconnect-messaging/channels/messaging-channels.controller';
import { MessagingContextualConversationService } from 'src/modules/inconnect-messaging/channels/messaging-contextual-conversation.service';
import { MessagingSenderDirectoryService } from 'src/modules/inconnect-messaging/channels/messaging-sender-directory.service';
import { MessagingSenderSettingsController } from 'src/modules/inconnect-messaging/channels/messaging-sender-settings.controller';
import { MessagingSenderSettingsService } from 'src/modules/inconnect-messaging/channels/messaging-sender-settings.service';
import { TypeOrmModule } from '@nestjs/typeorm';

import { CoreCommonApiModule } from 'src/engine/api/common/core-common-api.module';
import { InconnectRecordAccessModule } from 'src/engine/core-modules/inconnect-record-access/inconnect-record-access.module';
import { AuthModule } from 'src/engine/core-modules/auth/auth.module';
import { SecretEncryptionModule } from 'src/engine/core-modules/secret-encryption/secret-encryption.module';
import { SecureHttpClientModule } from 'src/engine/core-modules/secure-http-client/secure-http-client.module';
import { FileModule } from 'src/engine/core-modules/file/file.module';
import { JwtModule } from 'src/engine/core-modules/jwt/jwt.module';
import { UserWorkspaceEntity } from 'src/engine/core-modules/user-workspace/user-workspace.entity';
import { PermissionsModule } from 'src/engine/metadata-modules/permissions/permissions.module';
import { WorkspaceCacheModule } from 'src/engine/workspace-cache/workspace-cache.module';
import { WorkspaceCacheStorageModule } from 'src/engine/workspace-cache-storage/workspace-cache-storage.module';
import { provideWorkspaceScopedRepository } from 'src/engine/twenty-orm/workspace-scoped-repository/provide-workspace-scoped-repository';
import { InconnectMessagingWebhookRecoveryCronCommand } from 'src/modules/inconnect-messaging/commands/inconnect-messaging-webhook-recovery.cron.command';
import { InconnectMessagingDispatchRecoveryCronCommand } from 'src/modules/inconnect-messaging/commands/inconnect-messaging-dispatch-recovery.cron.command';
import { InconnectMessagingOutboxRecoveryCronCommand } from 'src/modules/inconnect-messaging/commands/inconnect-messaging-outbox-recovery.cron.command';
import { InconnectMessagingWebhookController } from 'src/modules/inconnect-messaging/controllers/inconnect-messaging-webhook.controller';
import { InconnectMessagingAttachmentController } from 'src/modules/inconnect-messaging/controllers/inconnect-messaging-attachment.controller';
import { InconnectMessagingProviderMediaController } from 'src/modules/inconnect-messaging/controllers/inconnect-messaging-provider-media.controller';
import { InconnectMessagingAttachmentEntity } from 'src/modules/inconnect-messaging/entities/attachment.entity';
import { InconnectMessagingConversationEntity } from 'src/modules/inconnect-messaging/entities/conversation.entity';
import { InconnectMessagingContextFieldEntity } from 'src/modules/inconnect-messaging/entities/context-field.entity';
import { InconnectMessagingPhoneIdentityFieldEntity } from 'src/modules/inconnect-messaging/entities/phone-identity-field.entity';
import { InconnectMessagingConversationMemberStateEntity } from 'src/modules/inconnect-messaging/entities/conversation-member-state.entity';
import { InconnectMessagingDispatchAttemptEntity } from 'src/modules/inconnect-messaging/entities/dispatch-attempt.entity';
import { InconnectMessagingConfigurationEntity } from 'src/modules/inconnect-messaging/entities/messaging-configuration.entity';
import { InconnectMessagingMessageEntity } from 'src/modules/inconnect-messaging/entities/message.entity';
import { InconnectMessagingOutboxEventEntity } from 'src/modules/inconnect-messaging/entities/outbox-event.entity';
import { InconnectMessagingOutboundUploadEntity } from 'src/modules/inconnect-messaging/entities/outbound-upload.entity';
import { InconnectMessagingProviderConnectionEntity } from 'src/modules/inconnect-messaging/entities/provider-connection.entity';
import { InconnectMessagingProviderStatusEventEntity } from 'src/modules/inconnect-messaging/entities/provider-status-event.entity';
import { InconnectMessagingWebhookReceiptEntity } from 'src/modules/inconnect-messaging/entities/webhook-receipt.entity';
import { InconnectMessagingProviderRegistry } from 'src/modules/inconnect-messaging/providers/messaging-provider-registry';
import { MetaWhatsappWebhookController } from 'src/modules/inconnect-messaging/controllers/meta-whatsapp-webhook.controller';
import { MetaGraphClient } from 'src/modules/inconnect-messaging/providers/meta/meta-graph-client';
import { MetaWhatsappMessagingProvider } from 'src/modules/inconnect-messaging/providers/meta/meta-whatsapp-messaging-provider';
import { MetaWhatsappWebhookIngress } from 'src/modules/inconnect-messaging/providers/meta/meta-whatsapp-webhook-ingress';
import { TwilioWhatsappMessagingProvider } from 'src/modules/inconnect-messaging/providers/twilio/twilio-whatsapp-messaging-provider';
import { TwilioWhatsappClientFactory } from 'src/modules/inconnect-messaging/providers/twilio/twilio-whatsapp-client.factory';
import { InconnectMessagingDispatchJob } from 'src/modules/inconnect-messaging/jobs/inconnect-messaging-dispatch.job';
import { InconnectMessagingDispatchRecoveryCronJob } from 'src/modules/inconnect-messaging/jobs/inconnect-messaging-dispatch-recovery.cron.job';
import { InconnectMessagingWebhookProcessingJob } from 'src/modules/inconnect-messaging/jobs/inconnect-messaging-webhook-processing.job';
import { InconnectMessagingWebhookRecoveryCronJob } from 'src/modules/inconnect-messaging/jobs/inconnect-messaging-webhook-recovery.cron.job';
import { InconnectMessagingOutboxPublishingJob } from 'src/modules/inconnect-messaging/jobs/inconnect-messaging-outbox-publishing.job';
import { InconnectMessagingOutboxRecoveryCronJob } from 'src/modules/inconnect-messaging/jobs/inconnect-messaging-outbox-recovery.cron.job';
import { InconnectMessagingReadResolver } from 'src/modules/inconnect-messaging/resolvers/inconnect-messaging-read.resolver';
import { InconnectMessagingSendResolver } from 'src/modules/inconnect-messaging/resolvers/inconnect-messaging-send.resolver';
import { InconnectMessagingSubscriptionResolver } from 'src/modules/inconnect-messaging/resolvers/inconnect-messaging-subscription.resolver';
import { InconnectMessagingTemplateResolver } from 'src/modules/inconnect-messaging/resolvers/inconnect-messaging-template.resolver';
import { InconnectMessagingOutboundUploadResolver } from 'src/modules/inconnect-messaging/resolvers/inconnect-messaging-outbound-upload.resolver';
import { InconnectMessagingWorkStateResolver } from 'src/modules/inconnect-messaging/resolvers/inconnect-messaging-work-state.resolver';
import { InconnectMessagingContextResolver } from 'src/modules/inconnect-messaging/resolvers/inconnect-messaging-context.resolver';
import { InconnectMessagingLinkResolver } from 'src/modules/inconnect-messaging/resolvers/inconnect-messaging-link.resolver';
import { InconnectMessagingPhoneIdentityResolver } from 'src/modules/inconnect-messaging/resolvers/inconnect-messaging-phone-identity.resolver';
import { InconnectMessagingAutoCreateResolver } from 'src/modules/inconnect-messaging/resolvers/inconnect-messaging-auto-create.resolver';
import { InconnectMessagingAuthorizationService } from 'src/modules/inconnect-messaging/services/inconnect-messaging-authorization.service';
import { MessagingFinancialEvidenceController } from 'src/modules/inconnect-messaging/accounting/messaging-financial-evidence.controller';
import { MetaBillingEvidenceService } from 'src/modules/inconnect-messaging/accounting/meta-billing-evidence.service';
import { MessagingAccountingCatalogService } from 'src/modules/inconnect-messaging/accounting/messaging-accounting-catalog.service';
import { MessagingAutomaticCostService } from 'src/modules/inconnect-messaging/accounting/messaging-automatic-cost.service';
import { MessagingCostEstimationService } from 'src/modules/inconnect-messaging/accounting/messaging-cost-estimation.service';
import { MessagingCostQueryService } from 'src/modules/inconnect-messaging/accounting/messaging-cost-query.service';
import { MessagingCostRequestService } from 'src/modules/inconnect-messaging/accounting/messaging-cost-request.service';
import { MessagingAutomaticCostJob } from 'src/modules/inconnect-messaging/jobs/messaging-automatic-cost.job';
import { InconnectMessagingFinancialResolver } from 'src/modules/inconnect-messaging/resolvers/inconnect-messaging-financial.resolver';
import {
  InconnectMessagingPricingQueryService,
  MESSAGING_PRICING_READ_AUTHORITY,
} from 'src/modules/inconnect-messaging/services/inconnect-messaging-pricing-query.service';
import { InconnectMessagingAuthorizedProviderContextService } from 'src/modules/inconnect-messaging/services/inconnect-messaging-authorized-provider-context.service';
import { InconnectMessagingConversationQueryService } from 'src/modules/inconnect-messaging/services/inconnect-messaging-conversation-query.service';
import { InconnectMessagingMessageQueryService } from 'src/modules/inconnect-messaging/services/inconnect-messaging-message-query.service';
import { InconnectMessagingOutboxService } from 'src/modules/inconnect-messaging/services/inconnect-messaging-outbox.service';
import { InconnectMessagingReadService } from 'src/modules/inconnect-messaging/services/inconnect-messaging-read.service';
import { InconnectMessagingSendService } from 'src/modules/inconnect-messaging/services/inconnect-messaging-send.service';
import { InconnectMessagingDispatchService } from 'src/modules/inconnect-messaging/services/inconnect-messaging-dispatch.service';
import { InconnectMessagingRealtimePublisherService } from 'src/modules/inconnect-messaging/services/inconnect-messaging-realtime-publisher.service';
import { InconnectMessagingRealtimeRecipientService } from 'src/modules/inconnect-messaging/services/inconnect-messaging-realtime-recipient.service';
import { InconnectMessagingProviderConnectionRoutingService } from 'src/modules/inconnect-messaging/services/inconnect-messaging-provider-connection-routing.service';
import { InconnectMessagingWebhookIngressService } from 'src/modules/inconnect-messaging/services/inconnect-messaging-webhook-ingress.service';
import { InconnectMessagingWebhookProcessingService } from 'src/modules/inconnect-messaging/services/inconnect-messaging-webhook-processing.service';
import { InconnectMessagingWebhookReceiptService } from 'src/modules/inconnect-messaging/services/inconnect-messaging-webhook-receipt.service';
import { InconnectMessagingSendCapabilitiesService } from 'src/modules/inconnect-messaging/services/inconnect-messaging-send-capabilities.service';
import { InconnectMessagingTemplateCatalogService } from 'src/modules/inconnect-messaging/services/inconnect-messaging-template-catalog.service';
import { InconnectMessagingMediaIngestionService } from 'src/modules/inconnect-messaging/services/inconnect-messaging-media-ingestion.service';
import { InconnectMessagingAttachmentAccessService } from 'src/modules/inconnect-messaging/services/inconnect-messaging-attachment-access.service';
import { InconnectMessagingOutboundUploadService } from 'src/modules/inconnect-messaging/services/inconnect-messaging-outbound-upload.service';
import { InconnectMessagingProviderMediaDeliveryService } from 'src/modules/inconnect-messaging/services/inconnect-messaging-provider-media-delivery.service';
import { InconnectMessagingMediaIngestionJob } from 'src/modules/inconnect-messaging/jobs/inconnect-messaging-media-ingestion.job';
import { InconnectMessagingMediaRecoveryCronJob } from 'src/modules/inconnect-messaging/jobs/inconnect-messaging-media-recovery.cron.job';
import { InconnectMessagingMediaRecoveryCronCommand } from 'src/modules/inconnect-messaging/commands/inconnect-messaging-media-recovery.cron.command';
import { InconnectMessagingWorkStateService } from 'src/modules/inconnect-messaging/services/inconnect-messaging-work-state.service';
import { InconnectMessagingContextConfigurationService } from 'src/modules/inconnect-messaging/services/inconnect-messaging-context-configuration.service';
import { InconnectMessagingContextService } from 'src/modules/inconnect-messaging/services/inconnect-messaging-context.service';
import { InconnectMessagingConversationLinkService } from 'src/modules/inconnect-messaging/services/inconnect-messaging-conversation-link.service';
import { InconnectMessagingLinkCandidateService } from 'src/modules/inconnect-messaging/services/inconnect-messaging-link-candidate.service';
import { InconnectMessagingPhoneIdentityConfigurationService } from 'src/modules/inconnect-messaging/services/inconnect-messaging-phone-identity-configuration.service';
import {
  InconnectMessagingBackgroundPhoneIdentityResolverService,
  InconnectMessagingPhoneIdentityResolverService,
} from 'src/modules/inconnect-messaging/services/inconnect-messaging-phone-identity-resolver.service';
import { InconnectMessagingInboundAutoLinkService } from 'src/modules/inconnect-messaging/services/inconnect-messaging-inbound-auto-link.service';
import { InconnectMessagingAutoCreateConfigurationService } from 'src/modules/inconnect-messaging/services/inconnect-messaging-auto-create-configuration.service';
import { InconnectMessagingAutoCreateEligibilityService } from 'src/modules/inconnect-messaging/services/inconnect-messaging-auto-create-eligibility.service';
import { InconnectMessagingAutoCreatePrimaryValidatorService } from 'src/modules/inconnect-messaging/services/inconnect-messaging-auto-create-primary-validator.service';
import { InconnectMessagingAutoCreateAuthorityService } from 'src/modules/inconnect-messaging/services/inconnect-messaging-auto-create-authority.service';
import { InconnectMessagingAutomationPrincipalService } from 'src/modules/inconnect-messaging/services/inconnect-messaging-automation-principal.service';
import { InconnectMessagingAutomationPrincipalProvisioningService } from 'src/modules/inconnect-messaging/services/inconnect-messaging-automation-principal-provisioning.service';
import { InconnectMessagingAutomationRecordAccessService } from 'src/modules/inconnect-messaging/services/inconnect-messaging-automation-record-access.service';
import { InconnectMessagingAutomationRecordCreateService } from 'src/modules/inconnect-messaging/services/inconnect-messaging-automation-record-create.service';
import { InconnectMessagingProvisionAutomationPrincipalCommand } from 'src/modules/inconnect-messaging/commands/inconnect-messaging-provision-automation-principal.command';

const INCONNECT_MESSAGING_ENTITIES = [
  InconnectMessagingConfigurationEntity,
  InconnectMessagingProviderConnectionEntity,
  InconnectMessagingConversationEntity,
  InconnectMessagingMessageEntity,
  InconnectMessagingDispatchAttemptEntity,
  InconnectMessagingWebhookReceiptEntity,
  InconnectMessagingProviderStatusEventEntity,
  InconnectMessagingOutboxEventEntity,
  InconnectMessagingAttachmentEntity,
  InconnectMessagingOutboundUploadEntity,
  InconnectMessagingConversationMemberStateEntity,
  InconnectMessagingContextFieldEntity,
  InconnectMessagingPhoneIdentityFieldEntity,
];

@Module({
  imports: [
    CoreCommonApiModule,
    CommunicationChannelModule,
    TypeOrmModule.forFeature([
      ...INCONNECT_MESSAGING_ENTITIES,
      UserWorkspaceEntity,
    ]),
    AuthModule,
    InconnectRecordAccessModule,
    SecretEncryptionModule,
    SecureHttpClientModule,
    FileModule,
    JwtModule,
    PermissionsModule,
    WorkspaceCacheModule,
    WorkspaceCacheStorageModule,
  ],
  providers: [
    InconnectMessagingFinancialResolver,
    MessagingSenderSettingsService,
    MessagingSenderDirectoryService,
    MessagingContextualConversationService,
    InconnectMessagingProviderRegistry,
    MetaGraphClient,
    MetaWhatsappMessagingProvider,
    MetaWhatsappWebhookIngress,
    TwilioWhatsappClientFactory,
    TwilioWhatsappMessagingProvider,
    InconnectMessagingAuthorizationService,
    InconnectMessagingPricingQueryService,
    {
      provide: MESSAGING_PRICING_READ_AUTHORITY,
      inject: [InconnectMessagingAuthorizationService],
      useFactory: (authorization: InconnectMessagingAuthorizationService) => ({
        canRead: authorization.canReadMessagingCosts.bind(authorization),
      }),
    },
    MessagingAccountingCatalogService,
    MetaBillingEvidenceService,
    MessagingAutomaticCostService,
    MessagingCostEstimationService,
    MessagingCostQueryService,
    MessagingCostRequestService,
    InconnectMessagingAuthorizedProviderContextService,
    InconnectMessagingConversationQueryService,
    InconnectMessagingMessageQueryService,
    InconnectMessagingReadService,
    InconnectMessagingReadResolver,
    InconnectMessagingContextService,
    InconnectMessagingContextConfigurationService,
    InconnectMessagingContextResolver,
    InconnectMessagingLinkCandidateService,
    InconnectMessagingConversationLinkService,
    InconnectMessagingLinkResolver,
    InconnectMessagingPhoneIdentityConfigurationService,
    InconnectMessagingPhoneIdentityResolverService,
    InconnectMessagingBackgroundPhoneIdentityResolverService,
    InconnectMessagingInboundAutoLinkService,
    InconnectMessagingPhoneIdentityResolver,
    InconnectMessagingAutoCreatePrimaryValidatorService,
    InconnectMessagingAutoCreateEligibilityService,
    InconnectMessagingAutoCreateAuthorityService,
    InconnectMessagingAutomationPrincipalService,
    InconnectMessagingAutomationPrincipalProvisioningService,
    InconnectMessagingAutomationRecordAccessService,
    InconnectMessagingAutomationRecordCreateService,
    InconnectMessagingProvisionAutomationPrincipalCommand,
    InconnectMessagingAutoCreateConfigurationService,
    InconnectMessagingAutoCreateResolver,
    InconnectMessagingWorkStateService,
    InconnectMessagingWorkStateResolver,
    InconnectMessagingSendService,
    InconnectMessagingSendResolver,
    InconnectMessagingTemplateCatalogService,
    InconnectMessagingMediaIngestionService,
    InconnectMessagingAttachmentAccessService,
    InconnectMessagingOutboundUploadService,
    InconnectMessagingOutboundUploadResolver,
    InconnectMessagingProviderMediaDeliveryService,
    InconnectMessagingMediaIngestionJob,
    InconnectMessagingMediaRecoveryCronJob,
    InconnectMessagingMediaRecoveryCronCommand,
    InconnectMessagingSendCapabilitiesService,
    InconnectMessagingTemplateResolver,
    InconnectMessagingDispatchService,
    InconnectMessagingDispatchJob,
    InconnectMessagingDispatchRecoveryCronJob,
    InconnectMessagingDispatchRecoveryCronCommand,
    InconnectMessagingSubscriptionResolver,
    InconnectMessagingRealtimeRecipientService,
    InconnectMessagingRealtimePublisherService,
    InconnectMessagingOutboxService,
    InconnectMessagingProviderConnectionRoutingService,
    InconnectMessagingWebhookIngressService,
    InconnectMessagingWebhookReceiptService,
    InconnectMessagingWebhookProcessingService,
    InconnectMessagingWebhookProcessingJob,
    InconnectMessagingWebhookRecoveryCronJob,
    InconnectMessagingWebhookRecoveryCronCommand,
    InconnectMessagingOutboxPublishingJob,
    InconnectMessagingOutboxRecoveryCronJob,
    MessagingAutomaticCostJob,
    InconnectMessagingOutboxRecoveryCronCommand,
    provideWorkspaceScopedRepository(InconnectMessagingConversationEntity),
    provideWorkspaceScopedRepository(InconnectMessagingConfigurationEntity),
    provideWorkspaceScopedRepository(InconnectMessagingMessageEntity),
  ],
  controllers: [
    MessagingFinancialEvidenceController,
    MessagingSenderSettingsController,
    MessagingChannelsController,
    InconnectMessagingWebhookController,
    MetaWhatsappWebhookController,
    InconnectMessagingAttachmentController,
    InconnectMessagingProviderMediaController,
  ],
  exports: [
    MessagingAccountingCatalogService,
    MessagingCostEstimationService,
    MessagingCostQueryService,
    InconnectMessagingProviderRegistry,
    InconnectMessagingAuthorizationService,
    InconnectMessagingConversationQueryService,
    InconnectMessagingWebhookRecoveryCronCommand,
    InconnectMessagingDispatchRecoveryCronCommand,
    InconnectMessagingOutboxRecoveryCronCommand,
    InconnectMessagingMediaRecoveryCronCommand,
  ],
})
export class InconnectMessagingModule {}
