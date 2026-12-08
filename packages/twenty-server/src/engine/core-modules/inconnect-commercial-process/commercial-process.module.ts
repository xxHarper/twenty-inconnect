import { Module } from '@nestjs/common';

import { CoreCommonApiModule } from 'src/engine/api/common/core-common-api.module';
import { CommercialProcessResolver } from 'src/engine/core-modules/inconnect-commercial-process/commercial-process.resolver';
import { CommercialProcessService } from 'src/engine/core-modules/inconnect-commercial-process/commercial-process.service';
import { CommercialProcessSettingsService } from 'src/engine/core-modules/inconnect-commercial-process/commercial-process-settings.service';
import { PermissionsModule } from 'src/engine/metadata-modules/permissions/permissions.module';
import { GlobalWorkspaceDataSourceModule } from 'src/engine/twenty-orm/global-workspace-datasource/global-workspace-datasource.module';
import { InconnectVoiceModule } from 'src/modules/inconnect-voice/inconnect-voice.module';

@Module({
  imports: [
    CoreCommonApiModule,
    PermissionsModule,
    GlobalWorkspaceDataSourceModule,
    InconnectVoiceModule,
  ],
  providers: [
    CommercialProcessResolver,
    CommercialProcessService,
    CommercialProcessSettingsService,
  ],
  exports: [CommercialProcessService],
})
export class CommercialProcessModule {}
