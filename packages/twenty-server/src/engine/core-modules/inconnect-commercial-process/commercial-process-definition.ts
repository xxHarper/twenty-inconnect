import { FieldMetadataType, RelationType } from 'twenty-shared/types';

import { UserInputError } from 'src/engine/core-modules/graphql/utils/graphql-errors.util';
import {
  type CommercialContactRequirements,
  parseCommercialContactRequirements,
} from 'src/engine/core-modules/inconnect-commercial-process/commercial-contact-definition';
import { type ConditionalFieldRuleSet } from 'src/engine/core-modules/inconnect-conditional-field-rules/conditional-field-rule-set';
import {
  type FieldDependencySet,
  getDependencyOptionKeys,
} from 'src/engine/core-modules/inconnect-field-dependencies/field-dependency-set';
import { type FieldMetadataEntity } from 'src/engine/metadata-modules/field-metadata/field-metadata.entity';

export type CommercialProcessDefinition = {
  stageFieldId: string;
  phaseFieldId: string;
  discardedOptionKey: string;
  completedOptionKey: string;
  discardDescriptionFieldId: string;
  discardBusinessFieldId: string;
  folioObjectId: string;
  folioNumberFieldId: string;
  folioDateFieldId: string;
  folioLeadFieldId: string;
  leadFoliosFieldId: string;
  contactRequirements?: CommercialContactRequirements;
};

export type CommercialProcessConfiguration = {
  revision: string | null;
  definition: CommercialProcessDefinition | null;
};

export type CommercialObjectStorage = {
  id: string;
  isActive: boolean;
  isRemote: boolean;
  isSystem: boolean;
  nameSingular: string;
  applicationUniversalIdentifier: string;
};

const DEFINITION_KEYS = [
  'stageFieldId',
  'phaseFieldId',
  'discardedOptionKey',
  'completedOptionKey',
  'discardDescriptionFieldId',
  'discardBusinessFieldId',
  'folioObjectId',
  'folioNumberFieldId',
  'folioDateFieldId',
  'folioLeadFieldId',
  'leadFoliosFieldId',
] as const satisfies readonly (keyof CommercialProcessDefinition)[];

export const invalidCommercialProcess = () =>
  new UserInputError(
    'Check the process fields, the permitted phases, the required discard rules, and the existing Folio relationship.',
  );

export const isCommercialUuid = (value: unknown): value is string =>
  typeof value === 'string' &&
  /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);

export const parseCommercialProcessDefinition = (candidate: unknown) => {
  if (typeof candidate !== 'object' || !candidate || Array.isArray(candidate)) {
    throw invalidCommercialProcess();
  }
  const input = candidate as Record<string, unknown>;
  const hasContactRequirements = Object.prototype.hasOwnProperty.call(
    input,
    'contactRequirements',
  );
  if (
    Object.keys(input).length !==
    DEFINITION_KEYS.length + Number(hasContactRequirements)
  ) {
    throw invalidCommercialProcess();
  }
  for (const key of DEFINITION_KEYS) {
    const value = input[key];
    if (key === 'discardedOptionKey' || key === 'completedOptionKey') {
      if (
        typeof value !== 'string' ||
        value.length > 303 ||
        !/^(id|value):.+$/.test(value)
      ) {
        throw invalidCommercialProcess();
      }
    } else if (!isCommercialUuid(value)) {
      throw invalidCommercialProcess();
    }
  }

  const definition = input as CommercialProcessDefinition;

  return hasContactRequirements
    ? {
        ...definition,
        contactRequirements: parseCommercialContactRequirements(
          input.contactRequirements,
        ),
      }
    : definition;
};

const requireField = (
  fields: readonly FieldMetadataEntity[],
  id: string,
  objectId: string,
  type: FieldMetadataType,
) => {
  const field = fields.find((field) => field.id === id);
  if (
    !field?.isActive ||
    field.isSystem ||
    field.objectMetadataId !== objectId ||
    field.type !== type
  ) {
    throw invalidCommercialProcess();
  }

  return field;
};

export const resolveCommercialProcess = ({
  objectId,
  definition,
  storage,
  fields,
  dependencies,
  rules,
}: {
  objectId: string;
  definition: CommercialProcessDefinition;
  storage: readonly CommercialObjectStorage[];
  fields: readonly FieldMetadataEntity[];
  dependencies: FieldDependencySet;
  rules: ConditionalFieldRuleSet;
}) => {
  const lead = storage.find((object) => object.id === objectId);
  const folio = storage.find(
    (object) => object.id === definition.folioObjectId,
  );
  if (
    !lead?.isActive ||
    lead.isRemote ||
    lead.isSystem ||
    !folio?.isActive ||
    folio.isRemote ||
    folio.isSystem ||
    lead.id === folio.id
  ) {
    throw invalidCommercialProcess();
  }
  const stage = requireField(
    fields,
    definition.stageFieldId,
    lead.id,
    FieldMetadataType.SELECT,
  );
  const phase = requireField(
    fields,
    definition.phaseFieldId,
    lead.id,
    FieldMetadataType.SELECT,
  );
  const description = requireField(
    fields,
    definition.discardDescriptionFieldId,
    lead.id,
    FieldMetadataType.TEXT,
  );
  const business = requireField(
    fields,
    definition.discardBusinessFieldId,
    lead.id,
    FieldMetadataType.SELECT,
  );
  const number = requireField(
    fields,
    definition.folioNumberFieldId,
    folio.id,
    FieldMetadataType.TEXT,
  );
  const date = requireField(
    fields,
    definition.folioDateFieldId,
    folio.id,
    FieldMetadataType.DATE,
  );
  const relation = requireField(
    fields,
    definition.folioLeadFieldId,
    folio.id,
    FieldMetadataType.RELATION,
  );
  const inverse = requireField(
    fields,
    definition.leadFoliosFieldId,
    lead.id,
    FieldMetadataType.RELATION,
  );
  if (
    new Set([stage.id, phase.id, description.id, business.id]).size !== 4 ||
    definition.completedOptionKey === definition.discardedOptionKey ||
    !getDependencyOptionKeys(stage).has(definition.completedOptionKey) ||
    !getDependencyOptionKeys(stage).has(definition.discardedOptionKey) ||
    !number.settings ||
    !('textValidation' in number.settings) ||
    !number.settings.textValidation ||
    !relation.settings ||
    !('relationType' in relation.settings) ||
    relation.settings.relationType !== RelationType.MANY_TO_ONE ||
    !inverse.settings ||
    !('relationType' in inverse.settings) ||
    inverse.settings.relationType !== RelationType.ONE_TO_MANY ||
    relation.relationTargetObjectMetadataId !== lead.id ||
    inverse.relationTargetObjectMetadataId !== folio.id ||
    relation.relationTargetFieldMetadataId !== inverse.id ||
    inverse.relationTargetFieldMetadataId !== relation.id
  ) {
    throw invalidCommercialProcess();
  }
  const dependency = dependencies.dependencies.find(
    (item) =>
      item.controllerFieldId === stage.id && item.dependentFieldId === phase.id,
  );
  const phaseKeys = getDependencyOptionKeys(phase);
  if (
    !dependency ||
    ![definition.completedOptionKey, definition.discardedOptionKey].every(
      (key) =>
        dependency.pairs.some(
          (pair) =>
            pair.controllerOptionKey === key &&
            phaseKeys.has(pair.dependentOptionKey),
        ),
    )
  ) {
    throw invalidCommercialProcess();
  }
  const hasDiscardRule = (id: string) =>
    rules.rules.some(
      (rule) =>
        rule.fieldId === id &&
        rule.visibility === 'when' &&
        rule.required === 'when' &&
        rule.condition?.controllerFieldId === stage.id &&
        rule.condition.optionKey === definition.discardedOptionKey,
    );
  if (!hasDiscardRule(description.id) || !hasDiscardRule(business.id)) {
    throw invalidCommercialProcess();
  }

  return {
    lead,
    folio,
    stage,
    phase,
    description,
    business,
    number,
    date,
    relation,
    dependency,
    rules: rules.rules,
  };
};

export const commercialOptionValue = (
  field: FieldMetadataEntity,
  key: string,
) => {
  const options = field.options as { id?: string; value: string }[] | null;
  return options?.find(
    (option) =>
      key === (option.id ? `id:${option.id}` : `value:${option.value}`),
  )?.value;
};

export const isCommercialDate = (value: unknown): value is string => {
  if (
    typeof value !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
    value.startsWith('0000')
  ) {
    return false;
  }
  const date = new Date(value + 'T00:00:00.000Z');
  return (
    Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
  );
};
