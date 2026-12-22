import { useQuery } from '@apollo/client/react';
import { useLingui } from '@lingui/react/macro';

import { useObjectMetadataItems } from '@/object-metadata/hooks/useObjectMetadataItems';
import { InconnectFolioAttributionDocument } from '~/generated-metadata/lead-intake-context';

export const FolioAttributionPanel = ({
  objectId,
  recordId,
}: {
  objectId: string;
  recordId: string;
}) => {
  const { t } = useLingui();
  const { objectMetadataItems } = useObjectMetadataItems();
  const { data } = useQuery(InconnectFolioAttributionDocument, {
    variables: { objectId, recordId },
    fetchPolicy: 'no-cache',
  });
  const snapshot = data?.inconnectFolioAttribution;
  if (
    !snapshot ||
    typeof snapshot !== 'object' ||
    !('attribution' in snapshot) ||
    !snapshot.attribution ||
    typeof snapshot.attribution !== 'object' ||
    Array.isArray(snapshot.attribution)
  )
    return null;
  const fields = objectMetadataItems.flatMap((object) => object.readableFields);
  const values = Object.entries(snapshot.attribution).flatMap(([id, value]) => {
    const field = fields.find((item) => item.id === id);
    if (
      !field ||
      (value !== null &&
        !['string', 'boolean', 'number'].includes(typeof value))
    )
      return [];
    const label = field.options?.find(
      (option) => option.value === value,
    )?.label;
    return [
      {
        id,
        label: field.label,
        value: label ?? (value === null ? '—' : String(value)),
      },
    ];
  });
  const attributedAt =
    'attributedAt' in snapshot &&
    typeof snapshot.attributedAt === 'string' &&
    Number.isFinite(Date.parse(snapshot.attributedAt))
      ? new Date(snapshot.attributedAt).toLocaleString()
      : undefined;
  return (
    <details>
      <summary>{t`Conversion attribution`}</summary>
      {attributedAt && <p>{t`Attributed intake: ${attributedAt}`}</p>}
      {values.length ? (
        <dl>
          {values.map(({ id, label, value }) => (
            <div key={id}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <p>{t`No attribution available.`}</p>
      )}
    </details>
  );
};
