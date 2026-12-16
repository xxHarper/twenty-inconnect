import { Module } from '@nestjs/common';

import { WorkspaceIteratorModule } from 'src/database/commands/command-runners/workspace-iterator.module';
import { RefreshVoicePermissionFlagsCommand } from 'src/database/commands/upgrade-version-command/2-32/2-32-workspace-command-1795608000001-refresh-voice-permission-flags.command';
import { RefreshMessagingAccountingFlagsCommand } from 'src/database/commands/upgrade-version-command/2-32/2-32-workspace-command-1797375600001-refresh-messaging-accounting-flags.command';
import { ApplicationModule } from 'src/engine/core-modules/application/application.module';
import { FlatPermissionFlagModule } from 'src/engine/metadata-modules/flat-permission-flag/flat-permission-flag.module';
import { WorkspaceCacheModule } from 'src/engine/workspace-cache/workspace-cache.module';
import { WorkspaceMigrationModule } from 'src/engine/workspace-manager/workspace-migration/workspace-migration.module';

@Module({
  imports: [
    ApplicationModule,
    FlatPermissionFlagModule,
    WorkspaceCacheModule,
    WorkspaceIteratorModule,
    WorkspaceMigrationModule,
  ],
  providers: [
    RefreshVoicePermissionFlagsCommand,
    RefreshMessagingAccountingFlagsCommand,
  ],
})
export class V2_32_UpgradeVersionCommandModule {}
