import { FieldMetadataType } from 'twenty-shared/types';
import { normalizePhoneIdentity } from 'twenty-shared/utils';
import { z } from 'zod';

import {
  LeadCaptureReview,
  type LeadCaptureFormConfiguration,
  type LeadCaptureMetaKey,
  type LeadCaptureMetaValues,
} from './lead-capture-input';
import { type LeadCaptureAnswers } from './lead-capture-meta';

export type LeadCaptureField = {
  id: string;
  name: string;
  label: string;
  type: FieldMetadataType;
  options: unknown;
};

export const leadCaptureMappableTypes: ReadonlySet<FieldMetadataType> = new Set(
  [
    FieldMetadataType.TEXT,
    FieldMetadataType.FULL_NAME,
    FieldMetadataType.EMAILS,
    FieldMetadataType.NUMBER,
    FieldMetadataType.BOOLEAN,
    FieldMetadataType.DATE,
    FieldMetadataType.DATE_TIME,
    FieldMetadataType.SELECT,
    FieldMetadataType.MULTI_SELECT,
  ],
);

export const leadCaptureOptions = (field: LeadCaptureField) =>
  z
    .array(
      z.object({
        label: z.string(),
        value: z.string(),
      }),
    )
    .safeParse(field.options).data ?? [];

const asText = (value: unknown) => {
  if (typeof value !== 'string' || !value.trim())
    throw new LeadCaptureReview('INVALID_FIELD_VALUE');
  return value.trim();
};

export const coerceLeadCaptureValue = (
  field: LeadCaptureField,
  value: unknown,
): unknown => {
  switch (field.type) {
    case FieldMetadataType.TEXT:
      return asText(value);
    case FieldMetadataType.FULL_NAME:
      return { firstName: asText(value), lastName: '' };
    case FieldMetadataType.EMAILS: {
      const address = z.string().email().safeParse(asText(value));
      if (address.success)
        return { primaryEmail: address.data, additionalEmails: [] };
      break;
    }
    case FieldMetadataType.NUMBER: {
      const input = typeof value === 'number' ? value : Number(asText(value));
      if (typeof value === 'string' && !/^-?\d+(\.\d+)?$/.test(value.trim()))
        break;
      if (Number.isFinite(input)) return input;
      break;
    }
    case FieldMetadataType.BOOLEAN:
      if (value === true || value === 'true') return true;
      if (value === false || value === 'false') return false;
      break;
    case FieldMetadataType.DATE_TIME: {
      const input = asText(value);

      if (
        /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})$/.test(
          input,
        ) &&
        Number.isFinite(Date.parse(input))
      )
        return new Date(input).toISOString();
      break;
    }
    case FieldMetadataType.DATE: {
      const input = asText(value);
      if (
        /^\d{4}-\d{2}-\d{2}$/.test(input) &&
        new Date(`${input}T00:00:00Z`).toJSON()?.slice(0, 10) === input
      )
        return input;
      break;
    }
    case FieldMetadataType.SELECT:
      if (leadCaptureOptions(field).some((option) => option.value === value))
        return value;
      break;
    case FieldMetadataType.MULTI_SELECT: {
      const selected = Array.isArray(value) ? [...new Set(value)] : [value];
      const options = leadCaptureOptions(field);
      if (
        selected.length &&
        selected.every((item) =>
          options.some((option) => option.value === item),
        )
      )
        return selected;
      break;
    }
    default:
      break;
  }
  throw new LeadCaptureReview('INVALID_FIELD_VALUE');
};

export const isLeadCaptureMetaDestination = (
  key: LeadCaptureMetaKey,
  type: FieldMetadataType,
) => {
  if (key === 'organic') return type === FieldMetadataType.BOOLEAN;
  if (key === 'createdTime')
    return (
      type === FieldMetadataType.TEXT || type === FieldMetadataType.DATE_TIME
    );
  if (key.endsWith('Id')) return type === FieldMetadataType.TEXT;
  return type === FieldMetadataType.TEXT || type === FieldMetadataType.SELECT;
};

export const mapLeadCaptureAnswers = (
  configuration: LeadCaptureFormConfiguration,
  answers: LeadCaptureAnswers,
  destinations: Map<string, LeadCaptureField>,
  metadata: LeadCaptureMetaValues = {},
) => {
  const byQuestion = new Map(
    answers.map(({ name, values }) => [
      name,
      values.map((value) => value.trim()).filter(Boolean),
    ]),
  );
  if (byQuestion.size !== answers.length)
    throw new LeadCaptureReview('AMBIGUOUS_ANSWERS');

  const identity = byQuestion.get(configuration.identityQuestion) ?? [];
  const phone =
    identity.length === 1
      ? normalizePhoneIdentity(identity[0], { defaultCountry: 'MX' })
      : null;
  if (!phone || !/^\+52\d{10}$/.test(phone))
    throw new LeadCaptureReview('INVALID_MEXICAN_PHONE');

  const payload: Record<string, unknown> = {};
  for (const mapping of configuration.mappings) {
    const field = destinations.get(mapping.fieldId);
    if (!field) throw new LeadCaptureReview('MAPPING_FIELD_UNAVAILABLE');
    if (mapping.meta !== undefined) {
      if (!isLeadCaptureMetaDestination(mapping.meta, field.type))
        throw new LeadCaptureReview('INVALID_META_MAPPING_DESTINATION');
      const value = metadata[mapping.meta];
      if (value !== undefined)
        payload[field.name] = coerceLeadCaptureValue(field, value);
      continue;
    }
    const source = mapping.question
      ? (byQuestion.get(mapping.question) ?? [])
      : [];
    if (source.length > 1 && field.type !== FieldMetadataType.MULTI_SELECT)
      throw new LeadCaptureReview('AMBIGUOUS_ANSWERS');
    const value =
      mapping.fixed ??
      (source.length
        ? field.type === FieldMetadataType.MULTI_SELECT
          ? source
          : source[0]
        : mapping.fallback);

    if (value !== undefined)
      payload[field.name] = coerceLeadCaptureValue(field, value);
  }

  return { phone, payload };
};

export const decideLeadCaptureIdentity = (
  rows: { id: string; live: boolean; unit: unknown }[],
  unit: unknown,
) => {
  if (rows.length > 1) throw new LeadCaptureReview('AMBIGUOUS_IDENTITY');
  const [match] = rows;
  if (!match) return null;
  if (!match.live) throw new LeadCaptureReview('DELETED_IDENTITY');
  if (match.unit === null || match.unit !== unit)
    throw new LeadCaptureReview('BUSINESS_UNIT_CONFLICT');
  return match.id;
};
