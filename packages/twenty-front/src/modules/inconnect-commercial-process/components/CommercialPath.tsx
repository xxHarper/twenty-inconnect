import { skipToken, useQuery } from '@apollo/client/react';
import { useLingui } from '@lingui/react/macro';
import { styled } from '@linaria/react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { AppPath } from 'twenty-shared/types';
import { getAppPath } from 'twenty-shared/utils';
import { Tag } from 'twenty-ui/data-display';
import { Button } from 'twenty-ui/input';
import { themeCssVariables } from 'twenty-ui/theme-constants';

import { currentWorkspaceMembersState } from '@/auth/states/currentWorkspaceMembersState';
import { CommercialTransitionModal } from '@/inconnect-commercial-process/components/CommercialTransitionModal';
import { useCommercialProcess } from '@/inconnect-commercial-process/hooks/useCommercialProcess';
import { useRefreshCommercialRecordPage } from '@/inconnect-commercial-process/hooks/useRefreshCommercialRecordPage';
import {
  commercialModalId,
  commercialTransitionRecordState,
} from '@/inconnect-commercial-process/states/commercialTransitionRecordState';
import {
  type CommercialHistory,
  type CommercialRecordState,
} from '@/inconnect-commercial-process/types/CommercialProcess';
import { useObjectMetadataItems } from '@/object-metadata/hooks/useObjectMetadataItems';
import { type EnrichedObjectMetadataItem } from '@/object-metadata/types/EnrichedObjectMetadataItem';
import { type FieldMetadataItem } from '@/object-metadata/types/FieldMetadataItem';
import { getFieldDependencyOptionKey } from '@/settings/data-model/field-dependencies/utils/fieldDependencies';
import { useModal } from '@/ui/layout/modal/hooks/useModal';
import { useAtomState } from '@/ui/utilities/state/jotai/hooks/useAtomState';
import { useAtomStateValue } from '@/ui/utilities/state/jotai/hooks/useAtomStateValue';
import {
  GetCommercialRecordStateDocument,
  GetCommercialTransitionHistoryDocument,
} from '~/generated-metadata/commercialProcess';

const StyledPanel = styled.section`
  display: grid;
  gap: ${themeCssVariables.spacing[3]};
  padding: ${themeCssVariables.spacing[4]};
  border-bottom: 1px solid ${themeCssVariables.border.color.light};
  min-width: 0;
`;

const StyledPath = styled.ol`
  display: flex;
  flex-wrap: wrap;
  gap: ${themeCssVariables.spacing[2]};
  list-style: none;
  margin: 0;
  padding: 0;

  li {
    align-items: center;
    border: 1px solid ${themeCssVariables.border.color.light};
    border-radius: ${themeCssVariables.border.radius.md};
    display: flex;
    min-width: 0;
    max-width: 100%;
    padding: ${themeCssVariables.spacing[1]};
  }

  li[aria-current='step'] {
    border: 2px solid ${themeCssVariables.font.color.primary};
    padding: calc(${themeCssVariables.spacing[1]} - 1px);
  }

  li span {
    overflow-wrap: anywhere;
    white-space: normal;
  }
`;

const StyledActions = styled.div`
  align-items: center;
  display: flex;
  flex-wrap: wrap;
  gap: ${themeCssVariables.spacing[2]};
`;

const StyledHistory = styled.ul`
  display: grid;
  gap: ${themeCssVariables.spacing[2]};
  margin: 0;
  max-height: min(28vh, 240px);
  overflow-y: auto;
  padding-inline-start: ${themeCssVariables.spacing[4]};
  overflow-wrap: anywhere;
`;

export const CommercialPath = ({
  object,
  recordId,
}: {
  object: EnrichedObjectMetadataItem;
  recordId: string;
}) => {
  const { configuration, refetch: refetchProcess } = useCommercialProcess(
    object.id,
    object.isRemote || object.isSystem,
  );
  const definition = configuration?.definition;
  const { t, i18n } = useLingui();
  const modalId = commercialModalId(recordId);
  const variables = { objectId: object.id, recordId };
  const [openRecord, setOpenRecord] = useAtomState(
    commercialTransitionRecordState,
  );
  const [historyOpen, setHistoryOpen] = useState(false);
  const { openModal, closeModal } = useModal();
  const { objectMetadataItems } = useObjectMetadataItems();
  const workspaceMembers = useAtomStateValue(currentWorkspaceMembersState);
  const refreshRecordPage = useRefreshCommercialRecordPage(object, recordId);

  const state = useQuery(
    GetCommercialRecordStateDocument,
    definition ? { variables, fetchPolicy: 'cache-and-network' } : skipToken,
  );
  const history = useQuery(
    GetCommercialTransitionHistoryDocument,
    definition && historyOpen
      ? { variables, fetchPolicy: 'cache-and-network' }
      : skipToken,
  );
  const current = state.data?.inconnectCommercialRecordState as
    | CommercialRecordState
    | null
    | undefined;
  const rows = history.data?.inconnectCommercialTransitionHistory as
    | CommercialHistory[]
    | undefined;
  const stage = object.readableFields.find(
    ({ id }) => id === definition?.stageFieldId,
  );
  const phase = object.readableFields.find(
    ({ id }) => id === definition?.phaseFieldId,
  );
  const folioObject = objectMetadataItems.find(
    ({ id }) => id === definition?.folioObjectId,
  );
  const close = () => {
    setOpenRecord(null);
    closeModal(modalId);
  };

  if (!definition || !stage || !phase) return null;
  if (!current) {
    return state.error ? (
      <StyledPanel role="status">{t`Commercial process is unavailable for this record.`}</StyledPanel>
    ) : null;
  }
  const label = (
    field: FieldMetadataItem,
    key: string | null,
    value: string | null,
  ) =>
    field.options?.find((option) =>
      key
        ? getFieldDependencyOptionKey(option) === key
        : option.value === value,
    )?.label ??
    value ??
    '—';
  const currentPhase = phase.options?.find(
    (option) => option.value === current.phase,
  );
  const refresh = () => {
    return Promise.allSettled([
      state.refetch(),
      refreshRecordPage(),
      ...(historyOpen ? [history.refetch()] : []),
    ]);
  };

  return (
    <StyledPanel aria-label={t`Commercial process`}>
      <StyledPath aria-label={t`Commercial stages`}>
        {[...(stage.options ?? [])]
          .sort((a, b) => a.position - b.position)
          .map((option) => (
            <li
              key={getFieldDependencyOptionKey(option)}
              aria-current={option.value === current.stage ? 'step' : undefined}
            >
              <Tag text={option.label} color={option.color} />
              {option.value === current.stage && (
                <span>&nbsp;{t`Current`}</span>
              )}
            </li>
          ))}
      </StyledPath>
      <StyledActions>
        <span>{t`Current phase`}</span>
        {currentPhase ? (
          <Tag text={currentPhase.label} color={currentPhase.color} />
        ) : (
          '—'
        )}
        {current.canEdit && (
          <Button
            title={t`Change stage and phase`}
            onClick={() => {
              setOpenRecord(recordId);
              openModal(modalId);
              if (definition.contactRequirements?.enabled) {
                void Promise.allSettled([state.refetch(), refetchProcess()]);
              }
            }}
          />
        )}
        <Button
          title={
            historyOpen
              ? t`Hide transition history`
              : t`Show transition history`
          }
          variant="secondary"
          onClick={() => setHistoryOpen((shown) => !shown)}
        />
      </StyledActions>
      {historyOpen &&
        (history.error ? (
          <div role="status">{t`Transition history is unavailable.`}</div>
        ) : rows?.length ? (
          <StyledHistory>
            {rows.map((row) => {
              const actor = workspaceMembers.find(
                ({ id }) => id === row.actorId,
              );
              return (
                <li key={row.attemptId}>
                  {label(stage, row.previousStageKey, row.previousStage)} ·{' '}
                  {label(phase, row.previousPhaseKey, row.previousPhase)}
                  {' → '}
                  {label(stage, row.stageKey, row.stage)} ·{' '}
                  {label(phase, row.phaseKey, row.phase)}
                  {' · '}
                  {new Date(row.appliedAt).toLocaleString(i18n.locale)}
                  {' · '}
                  {actor
                    ? [actor.name.firstName, actor.name.lastName]
                        .filter(Boolean)
                        .join(' ')
                    : row.actorId}
                  {row.folioId && folioObject && (
                    <>
                      {' '}
                      ·{' '}
                      <Link
                        to={getAppPath(AppPath.RecordShowPage, {
                          objectNameSingular: folioObject.nameSingular,
                          objectRecordId: row.folioId,
                        })}
                      >{t`Open Folio`}</Link>
                    </>
                  )}
                </li>
              );
            })}
          </StyledHistory>
        ) : (
          !history.loading && <div>{t`No transitions yet.`}</div>
        ))}
      {openRecord === recordId && current.canEdit && (
        <CommercialTransitionModal
          key={`${current.version}:${current.processRevision}`}
          object={object}
          recordId={recordId}
          modalId={modalId}
          definition={definition}
          current={current}
          stage={stage}
          phase={phase}
          onClose={close}
          onSaved={() => {
            close();
            void refresh();
          }}
        />
      )}
    </StyledPanel>
  );
};
