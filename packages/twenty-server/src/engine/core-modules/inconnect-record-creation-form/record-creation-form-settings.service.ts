import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';

import { DataSource } from 'typeorm';
import { isValidUuid } from 'twenty-shared/utils';

import { ConflictError } from 'src/engine/core-modules/graphql/utils/graphql-errors.util';
import {
  commercialTable,
  loadCommercialStorage,
} from 'src/engine/core-modules/inconnect-commercial-process/commercial-process-settings.service';
import {
  type CreationForm,
  commercialCreationFields,
  invalidCreationForm,
  isCreationField,
  validateCreationForm,
} from 'src/engine/core-modules/inconnect-record-creation-form/record-creation-form-definition';
import {
  lockCreationForm,
  readCreationForm,
  readCreationFormModel,
} from 'src/engine/core-modules/inconnect-record-creation-form/record-creation-form-store';

@Injectable()
export class RecordCreationFormSettingsService {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async read(workspaceId: string, objectId: string) {
    return this.dataSource.transaction('REPEATABLE READ', async (manager) => {
      const [object] = await loadCommercialStorage(manager, workspaceId, [
        objectId,
      ]);

      if (!object?.isActive || object.isRemote || object.isSystem) {
        throw invalidCreationForm();
      }

      const form = await readCreationForm(manager, workspaceId, objectId);
      const model = await readCreationFormModel(manager, workspaceId, objectId);
      const reserved = commercialCreationFields(model.process);

      return {
        ...form,
        compatibleFieldIds: model.fields
          .filter((field) => isCreationField(field) && !reserved.has(field.id))
          .map(({ id }) => id),
      };
    });
  }

  async replace(
    workspaceId: string,
    objectId: string,
    expectedRevision: string | null,
    enabled: boolean,
    fieldIds: string[],
  ): Promise<CreationForm> {
    if (fieldIds.length > 100 || fieldIds.some((id) => !isValidUuid(id))) {
      throw invalidCreationForm();
    }

    const normalizedIds = fieldIds.map((id) => id.toLowerCase());

    return this.dataSource.transaction('READ COMMITTED', async (manager) => {
      await lockCreationForm(manager, workspaceId, objectId);
      const [object] = await loadCommercialStorage(manager, workspaceId, [
        objectId,
      ]);

      if (!object?.isActive || object.isRemote || object.isSystem) {
        throw invalidCreationForm();
      }

      const table = commercialTable(workspaceId, object);

      // CP-02 through CP-04 publication locks the physical table first.
      await manager.query(`LOCK TABLE ${table} IN ROW EXCLUSIVE MODE`);
      const [currentObject] = await loadCommercialStorage(
        manager,
        workspaceId,
        [objectId],
      );

      if (
        !currentObject?.isActive ||
        currentObject.isRemote ||
        currentObject.isSystem ||
        commercialTable(workspaceId, currentObject) !== table
      ) {
        throw invalidCreationForm();
      }

      const current = await readCreationForm(manager, workspaceId, objectId);

      if (current.revision !== expectedRevision) {
        throw new ConflictError(
          'The creation form changed. Reload it before saving.',
          {
            subCode: 'INCONNECT_CREATION_FORM_STALE',
          },
        );
      }

      if (enabled) {
        const model = await readCreationFormModel(
          manager,
          workspaceId,
          objectId,
          true,
        );

        validateCreationForm({ ...model, fieldIds: normalizedIds });
      } else if (new Set(normalizedIds).size !== normalizedIds.length) {
        throw invalidCreationForm();
      } else {
        // Keep previously selected stale fields visible so an administrator can remove them.
        const model = await readCreationFormModel(
          manager,
          workspaceId,
          objectId,
          true,
        );
        const valid = new Set(
          model.fields.filter(isCreationField).map(({ id }) => id),
        );
        const reserved = commercialCreationFields(model.process);

        if (
          normalizedIds.some(
            (id) =>
              (!valid.has(id) || reserved.has(id)) &&
              !current.fieldIds.includes(id),
          )
        ) {
          throw invalidCreationForm();
        }
      }

      const [saved]: CreationForm[] = await manager.query(
        `INSERT INTO "core"."inconnectRecordCreationForm"
           ("workspaceId", "objectMetadataId", "revision", "enabled", "fieldIds")
         VALUES ($1, $2, 1, $3, $4)
         ON CONFLICT ("workspaceId", "objectMetadataId") DO UPDATE
           SET "revision" = "inconnectRecordCreationForm"."revision" + 1,
               "enabled" = EXCLUDED."enabled", "fieldIds" = EXCLUDED."fieldIds"
         RETURNING "revision"::text, "enabled", "fieldIds"`,
        [workspaceId, objectId, enabled, normalizedIds],
      );

      return saved;
    });
  }
}
