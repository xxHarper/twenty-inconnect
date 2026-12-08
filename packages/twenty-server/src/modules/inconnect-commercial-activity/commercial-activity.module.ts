import { Module } from '@nestjs/common';

import { CoreCommonApiModule } from 'src/engine/api/common/core-common-api.module';
import { TokenModule } from 'src/engine/core-modules/auth/token/token.module';
import { WorkspaceCacheStorageModule } from 'src/engine/workspace-cache-storage/workspace-cache-storage.module';
import { WorkspaceCacheModule } from 'src/engine/workspace-cache/workspace-cache.module';
import { CommercialActivityController } from 'src/modules/inconnect-commercial-activity/commercial-activity.controller';
import { CommercialActivityService } from 'src/modules/inconnect-commercial-activity/commercial-activity.service';
import { InconnectMessagingModule } from 'src/modules/inconnect-messaging/inconnect-messaging.module';
import { InconnectVoiceModule } from 'src/modules/inconnect-voice/inconnect-voice.module';

@Module({
  imports: [
    CoreCommonApiModule,
    TokenModule,
    WorkspaceCacheModule,
    WorkspaceCacheStorageModule,
    InconnectMessagingModule,
    InconnectVoiceModule,
  ],
  controllers: [CommercialActivityController],
  providers: [CommercialActivityService],
})
export class CommercialActivityModule {}
