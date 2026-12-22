import { Module } from '@nestjs/common';

import { CoreCommonApiModule } from 'src/engine/api/common/core-common-api.module';
import { AuthModule } from 'src/engine/core-modules/auth/auth.module';
import { CommercialProcessModule } from 'src/engine/core-modules/inconnect-commercial-process/commercial-process.module';
import { InconnectRecordAccessModule } from 'src/engine/core-modules/inconnect-record-access/inconnect-record-access.module';
import { PermissionsModule } from 'src/engine/metadata-modules/permissions/permissions.module';
import { GlobalWorkspaceDataSourceModule } from 'src/engine/twenty-orm/global-workspace-datasource/global-workspace-datasource.module';
import { WorkspaceCacheStorageModule } from 'src/engine/workspace-cache-storage/workspace-cache-storage.module';
import { WorkspaceCacheModule } from 'src/engine/workspace-cache/workspace-cache.module';

import { LeadCaptureCrm } from './lead-capture-crm';
import { LeadCaptureCronCommand } from './lead-capture-cron.command';
import { LeadCaptureMeta } from './lead-capture-meta';
import { LeadCaptureSettings } from './lead-capture-settings';
import { LeadCaptureSettingsController } from './lead-capture-settings.controller';
import { LeadCaptureStore } from './lead-capture-store';
import { LeadCaptureWebhookController } from './lead-capture-webhook.controller';
import { LeadCaptureWorker } from './lead-capture-worker';

@Module({
  imports: [
    CoreCommonApiModule,
    AuthModule,
    CommercialProcessModule,
    GlobalWorkspaceDataSourceModule,
    InconnectRecordAccessModule,
    PermissionsModule,
    WorkspaceCacheModule,
    WorkspaceCacheStorageModule,
  ],
  controllers: [LeadCaptureSettingsController, LeadCaptureWebhookController],
  providers: [
    LeadCaptureSettings,
    LeadCaptureCrm,
    LeadCaptureStore,
    LeadCaptureMeta,
    LeadCaptureWorker,
    LeadCaptureCronCommand,
  ],
  exports: [LeadCaptureCronCommand],
})
export class LeadCaptureModule {}
