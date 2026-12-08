import { Module } from '@nestjs/common';

import { CoreCommonApiModule } from 'src/engine/api/common/core-common-api.module';
import { CommercialProcessModule } from 'src/engine/core-modules/inconnect-commercial-process/commercial-process.module';
import { RecordCreationFormSettingsService } from 'src/engine/core-modules/inconnect-record-creation-form/record-creation-form-settings.service';
import { RecordCreationFormResolver } from 'src/engine/core-modules/inconnect-record-creation-form/record-creation-form.resolver';
import { RecordCreationFormService } from 'src/engine/core-modules/inconnect-record-creation-form/record-creation-form.service';
import { PermissionsModule } from 'src/engine/metadata-modules/permissions/permissions.module';
import { GlobalWorkspaceDataSourceModule } from 'src/engine/twenty-orm/global-workspace-datasource/global-workspace-datasource.module';

@Module({
  imports: [
    CoreCommonApiModule,
    CommercialProcessModule,
    PermissionsModule,
    GlobalWorkspaceDataSourceModule,
  ],
  providers: [
    RecordCreationFormResolver,
    RecordCreationFormService,
    RecordCreationFormSettingsService,
  ],
})
export class RecordCreationFormModule {}
