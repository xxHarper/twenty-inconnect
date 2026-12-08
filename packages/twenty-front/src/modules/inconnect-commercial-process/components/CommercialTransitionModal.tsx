import { skipToken, useMutation, useQuery } from '@apollo/client/react';
import { useLingui } from '@lingui/react/macro';
import { styled } from '@linaria/react';
import { useRef, useState } from 'react';
import { FieldMetadataType } from 'twenty-shared/types';
import { Button } from 'twenty-ui/input';
import { themeCssVariables } from 'twenty-ui/theme-constants';

import {
  type CommercialAttempt,
  type CommercialDefinition,
  type CommercialRecordState,
} from '@/inconnect-commercial-process/types/CommercialProcess';
import {
  commercialCompanions,
  currentCommercialDate,
  permittedCommercialPhases,
} from '@/inconnect-commercial-process/utils/commercialTransitionForm';
import { type EnrichedObjectMetadataItem } from '@/object-metadata/types/EnrichedObjectMetadataItem';
import { type FieldMetadataItem } from '@/object-metadata/types/FieldMetadataItem';
import { useConditionalFieldRules } from '@/settings/data-model/conditional-field-rules/hooks/useConditionalFieldRules';
import { useFieldDependencies } from '@/settings/data-model/field-dependencies/hooks/useFieldDependencies';
import { getFieldDependencyOptionKey } from '@/settings/data-model/field-dependencies/utils/fieldDependencies';
import { ModalStatefulWrapper } from '@/ui/layout/modal/components/ModalStatefulWrapper';
import {
  ExecuteCommercialTransitionDocument,
  GetCommercialRecordStateDocument,
} from '~/generated-metadata/commercialProcess';

const StyledForm = styled.form`
  display: grid;
  gap: ${themeCssVariables.spacing[3]};
  min-width: 0;
  width: 100%;
  overflow-wrap: anywhere;

  h2,
  h3,
  p {
    margin: 0;
  }

  label {
    display: grid;
    gap: ${themeCssVariables.spacing[1]};
    min-width: 0;
  }

  select,
  input,
  textarea {
    background: ${themeCssVariables.background.primary};
    border: 1px solid ${themeCssVariables.border.color.medium};
    border-radius: ${themeCssVariables.border.radius.sm};
    box-sizing: border-box;
    color: ${themeCssVariables.font.color.primary};
    max-width: 100%;
    padding: ${themeCssVariables.spacing[2]};
  }
`;

const StyledPair = styled.div`
  display: grid;
  gap: ${themeCssVariables.spacing[3]};
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 155px), 1fr));
`;

const StyledActions = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: ${themeCssVariables.spacing[2]};
  justify-content: flex-end;
`;

const optionKeyFor = (field: FieldMetadataItem, value: string | null) => {
  const option = field.options?.find((candidate) => candidate.value === value);
  return option ? getFieldDependencyOptionKey(option) : '';
};

export const CommercialTransitionModal = ({
  object,
  recordId,
  modalId,
  definition,
  current,
  stage,
  phase,
  onClose,
  onSaved,
}: {
  object: EnrichedObjectMetadataItem;
  recordId: string;
  modalId: string;
  definition: CommercialDefinition;
  current: CommercialRecordState;
  stage: FieldMetadataItem;
  phase: FieldMetadataItem;
  onClose: () => void;
  onSaved: () => void;
}) => {
  const { t } = useLingui();
  const [stageKey, setStageKey] = useState(() =>
    optionKeyFor(stage, current.stage),
  );
  const [phaseKey, setPhaseKey] = useState(() =>
    optionKeyFor(phase, current.phase),
  );
  const [values, setValues] = useState<Record<string, string>>({});
  const [number, setNumber] = useState('');
  const [date, setDate] = useState(currentCommercialDate);
  const [error, setError] = useState('');
  const [submit, { loading }] = useMutation(
    ExecuteCommercialTransitionDocument,
  );
  const inFlight = useRef(false);
  const attempt = useRef<{ serialized: string; id: string } | undefined>(
    undefined,
  );
  const dependencies = useFieldDependencies(object.id);
  const conditionalFields = useConditionalFieldRules(object.id);
  const dependency =
    dependencies.data?.inconnectFieldDependencies.dependencies.find(
      (candidate) =>
        candidate.controllerFieldId === stage.id &&
        candidate.dependentFieldId === phase.id,
    );
  const rules =
    conditionalFields.data?.inconnectConditionalFieldRules.rules ?? [];
  const metadataReady =
    dependencies.data?.inconnectFieldDependencies.revision ===
      current.dependenciesRevision &&
    conditionalFields.data?.inconnectConditionalFieldRules.revision ===
      current.rulesRevision;
  const phases = permittedCommercialPhases(dependency, phase, stageKey);
  const newStage = stage.options?.find(
    (option) => getFieldDependencyOptionKey(option) === stageKey,
  );
  const newPhase = phases.find(
    (option) => getFieldDependencyOptionKey(option) === phaseKey,
  );
  const stageChanged = newStage?.value !== current.stage;
  const requirement = definition.contactRequirements;
  const shouldCheckContact =
    !!newStage &&
    stageChanged &&
    requirement?.enabled === true &&
    (optionKeyFor(stage, current.stage) === requirement.originStageOptionKey ||
      current.contact?.state === 'unavailable');
  const contactQuery = useQuery(
    GetCommercialRecordStateDocument,
    shouldCheckContact
      ? {
          variables: { objectId: object.id, recordId },
          fetchPolicy: 'no-cache',
          notifyOnNetworkStatusChange: true,
        }
      : skipToken,
  );
  const checkedRecord = contactQuery.data?.inconnectCommercialRecordState as
    | CommercialRecordState
    | null
    | undefined;
  const checkStale =
    checkedRecord != null &&
    (!checkedRecord.canEdit ||
      checkedRecord.version !== current.version ||
      checkedRecord.processRevision !== current.processRevision);
  const contact = checkedRecord?.contact;
  const contactReady =
    !shouldCheckContact ||
    (!contactQuery.loading &&
      !contactQuery.error &&
      !checkStale &&
      (contact?.state === 'not-applicable' || contact?.state === 'satisfied'));
  const refreshContact = () =>
    void contactQuery.refetch().catch(() => undefined);
  const createsFolio =
    stageChanged && stageKey === definition.completedOptionKey;
  const isDiscard = stageKey === definition.discardedOptionKey;
  const companions = commercialCompanions(
    definition,
    object.fields,
    rules,
    current,
    stageKey,
    newStage?.value ?? '',
    newPhase?.value ?? '',
    values,
  );
  const canWrite = (id: string) =>
    object.updatableFields.some(
      (field) => field.id === id && field.isUIEditable !== false,
    );
  const blocked = companions.some((field) => !canWrite(field.id));
  const ready =
    current.canEdit &&
    metadataReady &&
    contactReady &&
    !!newStage &&
    !!newPhase &&
    (stageChanged || newPhase.value !== current.phase) &&
    !blocked &&
    companions.every((field) => values[field.id]?.trim()) &&
    (!createsFolio || (!!number.trim() && !!date));

  const close = () => {
    if (!inFlight.current) onClose();
  };
  const save = async () => {
    if (!ready || inFlight.current) return;
    const payload: Omit<CommercialAttempt, 'attemptId'> = {
      version: current.version,
      processRevision: current.processRevision,
      rulesRevision: current.rulesRevision,
      dependenciesRevision: current.dependenciesRevision,
      stageKey,
      phaseKey,
      extras: Object.fromEntries(companions.map(({ id }) => [id, values[id]])),
      folio: createsFolio ? { number, date } : null,
    };
    const serialized = JSON.stringify(payload);
    if (attempt.current?.serialized !== serialized) {
      attempt.current = { serialized, id: crypto.randomUUID() };
    }
    inFlight.current = true;
    setError('');
    try {
      const result = await submit({
        variables: {
          objectId: object.id,
          recordId,
          input: { ...payload, attemptId: attempt.current.id },
        },
      });
      if (!result.data?.executeInconnectCommercialTransition)
        throw new Error(t`The transition could not be confirmed.`);
      onSaved();
    } catch (reason) {
      if (shouldCheckContact) refreshContact();
      setError(
        reason instanceof Error
          ? reason.message
          : t`The transition could not be saved.`,
      );
    } finally {
      inFlight.current = false;
    }
  };
  const changeStage = (next: string) => {
    setStageKey(next);
    const permitted = permittedCommercialPhases(dependency, phase, next);
    setPhaseKey(
      permitted.length === 1 ? getFieldDependencyOptionKey(permitted[0]) : '',
    );
    setValues({});
    setError('');
  };

  return (
    <ModalStatefulWrapper
      modalInstanceId={modalId}
      isClosable
      onClose={close}
      shouldCloseModalOnClickOutsideOrEscape={!loading}
      renderInDocumentBody
      smallBorderRadius
      autoHeight
    >
      <StyledForm
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <h2>{t`Change stage and phase`}</h2>
        <p>
          {t`Current stage`} ·{' '}
          {stage.options?.find((option) => option.value === current.stage)
            ?.label ?? '—'}
          <br />
          {t`Current phase`} ·{' '}
          {phase.options?.find((option) => option.value === current.phase)
            ?.label ?? '—'}
        </p>
        <StyledPair>
          <label>
            {t`New stage`}
            <select
              value={stageKey}
              disabled={loading || !metadataReady}
              onChange={(event) => changeStage(event.target.value)}
              required
            >
              <option value="">{t`Select a stage`}</option>
              {[...(stage.options ?? [])]
                .sort((a, b) => a.position - b.position)
                .map((option) => (
                  <option
                    key={option.value}
                    value={getFieldDependencyOptionKey(option)}
                  >
                    {option.label}
                  </option>
                ))}
            </select>
          </label>
          <label>
            {t`New phase`}
            <select
              value={phaseKey}
              disabled={loading || !metadataReady || !phases.length}
              onChange={(event) => setPhaseKey(event.target.value)}
              required
            >
              <option value="">{t`Select a phase`}</option>
              {phases.map((option) => (
                <option
                  key={option.value}
                  value={getFieldDependencyOptionKey(option)}
                >
                  {option.label}
                </option>
              ))}
            </select>
          </label>
        </StyledPair>
        {metadataReady && stageKey && !phases.length && (
          <p role="status">{t`No phase is available for this stage.`}</p>
        )}
        {!metadataReady && (
          <p role="status">{t`Loading or refreshing the commercial rules…`}</p>
        )}
        {shouldCheckContact && (
          <div>
            {contactQuery.loading ? (
              <p role="status">{t`Checking contact requirements…`}</p>
            ) : checkStale ? (
              <p role="alert">{t`The lead or process has changed. Reopen the transition to continue.`}</p>
            ) : contactQuery.error ||
              !contact ||
              contact.state === 'unavailable' ? (
              <p role="alert">{t`Contact requirements could not be checked. Try refreshing.`}</p>
            ) : contact.state === 'required' ? (
              <div role="status">
                <p>{t`Meet one of the call requirements before changing stage.`}</p>
                <p>{t`Required long calls: ${contact.thresholds.minimumLongCalls} (${contact.thresholds.longCallSeconds} seconds or more).`}</p>
                <p>{t`Required short calls: ${contact.thresholds.minimumShortCalls}.`}</p>
                {contact.visibleCalls && (
                  <>
                    <p>{t`Calls you can see: ${contact.visibleCalls.long} long and ${contact.visibleCalls.short} short.`}</p>
                    {contact.visibleCalls.unconfirmed > 0 && (
                      <p>{t`Some of your visible calls are still in progress or have no confirmed duration.`}</p>
                    )}
                  </>
                )}
              </div>
            ) : null}
            <Button
              title={t`Refresh contact check`}
              type="button"
              variant="secondary"
              disabled={loading || contactQuery.loading}
              onClick={refreshContact}
            />
          </div>
        )}
        {isDiscard && (
          <p>{t`Enter the reasons for this discard. Previous reasons are kept until you save.`}</p>
        )}
        {companions
          .filter(({ id }) => canWrite(id))
          .map((field) => {
            const update = (value: string) =>
              setValues((previous) => ({ ...previous, [field.id]: value }));
            return (
              <label key={field.id}>
                {field.label}
                {field.type === FieldMetadataType.SELECT ? (
                  <select
                    value={values[field.id] ?? ''}
                    disabled={loading}
                    required
                    onChange={(event) => update(event.target.value)}
                  >
                    <option value="">{t`Select an option`}</option>
                    {field.options?.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                ) : (
                  <textarea
                    value={values[field.id] ?? ''}
                    disabled={loading}
                    required
                    rows={3}
                    onChange={(event) => update(event.target.value)}
                  />
                )}
              </label>
            );
          })}
        {blocked && (
          <p role="alert">{t`You cannot edit a field that this transition requires.`}</p>
        )}
        {createsFolio && (
          <>
            <h3>{t`New Folio`}</h3>
            <StyledPair>
              <label>
                {t`Folio number`}
                <input
                  type="text"
                  value={number}
                  disabled={loading}
                  autoComplete="off"
                  required
                  onChange={(event) => setNumber(event.target.value)}
                />
              </label>
              <label>
                {t`Folio date`}
                <input
                  type="date"
                  value={date}
                  disabled={loading}
                  required
                  onChange={(event) => setDate(event.target.value)}
                />
              </label>
            </StyledPair>
          </>
        )}
        {error && <p role="alert">{error}</p>}
        <StyledActions>
          <Button
            title={t`Cancel`}
            type="button"
            variant="secondary"
            disabled={loading}
            onClick={close}
          />
          <Button
            title={
              createsFolio ? t`Complete and create Folio` : t`Save transition`
            }
            type="submit"
            disabled={!ready || loading}
          />
        </StyledActions>
      </StyledForm>
    </ModalStatefulWrapper>
  );
};
