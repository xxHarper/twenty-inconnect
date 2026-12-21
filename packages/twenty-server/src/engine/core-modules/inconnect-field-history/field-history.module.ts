import { Module } from '@nestjs/common';

import { CoreCommonApiModule } from 'src/engine/api/common/core-common-api.module';
import { FieldHistoryReaderService } from 'src/engine/core-modules/inconnect-field-history/field-history-reader.service';
import { FieldHistorySettingsService } from 'src/engine/core-modules/inconnect-field-history/field-history-settings.service';
import { FieldHistoryResolver } from 'src/engine/core-modules/inconnect-field-history/field-history.resolver';
import { InconnectRecordAccessModule } from 'src/engine/core-modules/inconnect-record-access/inconnect-record-access.module';
import { PermissionsModule } from 'src/engine/metadata-modules/permissions/permissions.module';
import { WorkspaceCacheModule } from 'src/engine/workspace-cache/workspace-cache.module';

@Module({
  imports: [
    CoreCommonApiModule,
    InconnectRecordAccessModule,
    PermissionsModule,
    WorkspaceCacheModule,
  ],
  providers: [
    FieldHistoryResolver,
    FieldHistorySettingsService,
    FieldHistoryReaderService,
  ],
})
export class FieldHistoryModule {}
