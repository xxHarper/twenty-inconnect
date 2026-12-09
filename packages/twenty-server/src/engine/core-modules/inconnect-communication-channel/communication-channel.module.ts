import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { TokenModule } from 'src/engine/core-modules/auth/token/token.module';
import { CommunicationChannelAuthorizationService } from 'src/engine/core-modules/inconnect-communication-channel/communication-channel-authorization.service';
import { CommunicationChannelSettingsController } from 'src/engine/core-modules/inconnect-communication-channel/communication-channel-settings.controller';
import { CommunicationChannelSettingsService } from 'src/engine/core-modules/inconnect-communication-channel/communication-channel-settings.service';
import { CommunicationChannelEntity } from 'src/engine/core-modules/inconnect-communication-channel/entities/communication-channel.entity';
import { CommunicationChannelMemberEntity } from 'src/engine/core-modules/inconnect-communication-channel/entities/communication-channel-member.entity';
import { CommunicationChannelTeamEntity } from 'src/engine/core-modules/inconnect-communication-channel/entities/communication-channel-team.entity';
import { InconnectRecordAccessModule } from 'src/engine/core-modules/inconnect-record-access/inconnect-record-access.module';
import { PermissionsModule } from 'src/engine/metadata-modules/permissions/permissions.module';
import { WorkspaceCacheStorageModule } from 'src/engine/workspace-cache-storage/workspace-cache-storage.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      CommunicationChannelEntity,
      CommunicationChannelMemberEntity,
      CommunicationChannelTeamEntity,
    ]),
    InconnectRecordAccessModule,
    PermissionsModule,
    TokenModule,
    WorkspaceCacheStorageModule,
  ],
  controllers: [CommunicationChannelSettingsController],
  providers: [
    CommunicationChannelAuthorizationService,
    CommunicationChannelSettingsService,
  ],
  exports: [
    CommunicationChannelAuthorizationService,
    CommunicationChannelSettingsService,
  ],
})
export class CommunicationChannelModule {}
