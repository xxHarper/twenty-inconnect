import { Module } from '@nestjs/common';

import { CoreCommonApiModule } from 'src/engine/api/common/core-common-api.module';
import { TokenModule } from 'src/engine/core-modules/auth/token/token.module';
import { PermissionsModule } from 'src/engine/metadata-modules/permissions/permissions.module';
import { InconnectRecordAccessModule } from 'src/engine/core-modules/inconnect-record-access/inconnect-record-access.module';
import { RedisClientModule } from 'src/engine/core-modules/redis-client/redis-client.module';
import { SecretEncryptionModule } from 'src/engine/core-modules/secret-encryption/secret-encryption.module';
import { WorkspaceCacheStorageModule } from 'src/engine/workspace-cache-storage/workspace-cache-storage.module';
import { WorkspaceCacheModule } from 'src/engine/workspace-cache/workspace-cache.module';
import { InconnectVoiceDestinationService } from 'src/modules/inconnect-voice/inconnect-voice-destination.service';
import { InconnectVoiceDirectoryService } from 'src/modules/inconnect-voice/inconnect-voice-directory.service';
import { InconnectVoiceCallStore } from 'src/modules/inconnect-voice/inconnect-voice-call.store';
import { InconnectVoiceController } from 'src/modules/inconnect-voice/inconnect-voice.controller';
import { InconnectVoiceProviderService } from 'src/modules/inconnect-voice/inconnect-voice-provider.service';
import { InconnectVoiceInboundController } from 'src/modules/inconnect-voice/inconnect-voice-inbound.controller';
import { InconnectVoiceInboundService } from 'src/modules/inconnect-voice/inconnect-voice-inbound.service';
import { InconnectVoiceInboundSessionService } from 'src/modules/inconnect-voice/inconnect-voice-inbound-session.service';
import { InconnectVoiceInboundStore } from 'src/modules/inconnect-voice/inconnect-voice-inbound.store';
import { InconnectVoiceRoutingService } from 'src/modules/inconnect-voice/inconnect-voice-routing.service';
import { InconnectVoiceConferenceAgentsService } from 'src/modules/inconnect-voice/inconnect-voice-conference-agents.service';
import { InconnectVoiceConferenceRecoveryService } from 'src/modules/inconnect-voice/inconnect-voice-conference-recovery.service';
import { InconnectVoiceConferenceWebhookService } from 'src/modules/inconnect-voice/inconnect-voice-conference-webhook.service';
import { InconnectVoiceConferenceController } from 'src/modules/inconnect-voice/inconnect-voice-conference.controller';
import { InconnectVoiceConferenceService } from 'src/modules/inconnect-voice/inconnect-voice-conference.service';
import { InconnectVoiceConferenceStore } from 'src/modules/inconnect-voice/inconnect-voice-conference.store';
import { InconnectVoiceService } from 'src/modules/inconnect-voice/inconnect-voice.service';

import { VoiceRecordingCaptureService } from 'src/modules/inconnect-voice/recording/voice-recording-capture.service';
import { VoiceRecordingRecoveryService } from 'src/modules/inconnect-voice/recording/voice-recording-recovery.service';
import { VoiceRecordingStore } from 'src/modules/inconnect-voice/recording/voice-recording-store';
import { VoiceRecordingController } from 'src/modules/inconnect-voice/recording/voice-recording.controller';

import { CommunicationChannelModule } from 'src/engine/core-modules/inconnect-communication-channel/communication-channel.module';
import { InconnectVoiceLinesController } from 'src/modules/inconnect-voice/inconnect-voice-lines.controller';
import { InconnectVoiceLinesService } from 'src/modules/inconnect-voice/inconnect-voice-lines.service';

@Module({
  imports: [
    CoreCommonApiModule,
    CommunicationChannelModule,
    TokenModule,
    PermissionsModule,
    InconnectRecordAccessModule,
    RedisClientModule,
    SecretEncryptionModule,
    WorkspaceCacheModule,
    WorkspaceCacheStorageModule,
  ],
  exports: [InconnectVoiceService],
  controllers: [
    InconnectVoiceController,
    InconnectVoiceLinesController,
    InconnectVoiceInboundController,
    InconnectVoiceConferenceController,
    VoiceRecordingController,
  ],
  providers: [
    InconnectVoiceLinesService,
    InconnectVoiceDestinationService,
    InconnectVoiceDirectoryService,
    InconnectVoiceService,
    InconnectVoiceCallStore,
    InconnectVoiceProviderService,
    InconnectVoiceInboundService,
    InconnectVoiceInboundSessionService,
    InconnectVoiceInboundStore,
    InconnectVoiceRoutingService,
    InconnectVoiceConferenceAgentsService,
    InconnectVoiceConferenceStore,
    InconnectVoiceConferenceService,
    InconnectVoiceConferenceWebhookService,
    InconnectVoiceConferenceRecoveryService,
    VoiceRecordingStore,
    VoiceRecordingCaptureService,
    VoiceRecordingRecoveryService,
  ],
})
export class InconnectVoiceModule {}
