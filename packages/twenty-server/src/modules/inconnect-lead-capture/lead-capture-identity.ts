import { FieldMetadataType } from 'twenty-shared/types';
import { type QueryRunner } from 'typeorm';

import { computeCompositeColumnName } from 'src/engine/metadata-modules/field-metadata/utils/compute-column-name.util';
import { type parseInconnectPhoneIdentity } from 'src/engine/utils/inconnect-phone-identity.util';
import { escapeIdentifier } from 'src/engine/workspace-manager/workspace-migration/utils/remove-sql-injection.util';

import { type LeadCaptureField } from './lead-capture-mapping';

type LeadCaptureIdentityCandidate = {
  id: string;
  live: boolean;
  unit: unknown;
  phoneMatches: boolean;
};

// PostgreSQL and JavaScript must strip the same surrounding whitespace.
const EMAIL_TRIM_CHARACTERS =
  '\t\n\v\f\r \u00a0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200a\u2028\u2029\u202f\u205f\u3000\ufeff';

export const findLeadCaptureIdentityCandidates = async ({
  runner,
  schema,
  table,
  unitField,
  phoneColumns,
  matchOnlyPhoneColumns = [],
  phoneIdentity,
  email,
}: {
  runner: Pick<QueryRunner, 'query'>;
  schema: string;
  table: string;
  unitField: Pick<LeadCaptureField, 'name'>;
  phoneColumns: string[];
  matchOnlyPhoneColumns?: string[][];
  phoneIdentity: ReturnType<typeof parseInconnectPhoneIdentity>;
  email?: { field: LeadCaptureField; identity: string };
}): Promise<LeadCaptureIdentityCandidate[]> => {
  const phonePredicate = [phoneColumns, ...matchOnlyPhoneColumns]
    .map((columns) =>
      columns
        .map((name, index) => `${escapeIdentifier(name)}=$${index + 1}`)
        .join(' AND '),
    )
    .map((condition) =>
      matchOnlyPhoneColumns.length ? `(${condition})` : condition,
    )
    .join(' OR ');
  const emailColumn = email
    ? computeCompositeColumnName(email.field, {
        name: 'primaryEmail',
        type: FieldMetadataType.TEXT,
        hidden: false,
        isRequired: false,
      })
    : undefined;
  const emailPredicate = emailColumn
    ? ` OR lower(btrim(${escapeIdentifier(emailColumn)}, $5) COLLATE "C")=$4`
    : '';

  // This bounded private lookup only returns correlation, liveness and the
  // commercial unit. Deleted rows must participate in conflict classification.
  return runner.query(
    `SELECT id, "deletedAt" IS NULL AS live, ${escapeIdentifier(unitField.name)} AS unit,
       (${phonePredicate}) IS TRUE AS "phoneMatches"
     FROM ${escapeIdentifier(schema)}.${escapeIdentifier(table)}
     WHERE (${phonePredicate})${emailPredicate}
     LIMIT 2 FOR SHARE`,
    [
      phoneIdentity?.countryCode ?? null,
      phoneIdentity?.callingCode ?? null,
      phoneIdentity?.nationalNumber ?? null,
      ...(email ? [email.identity, EMAIL_TRIM_CHARACTERS] : []),
    ],
  );
};
